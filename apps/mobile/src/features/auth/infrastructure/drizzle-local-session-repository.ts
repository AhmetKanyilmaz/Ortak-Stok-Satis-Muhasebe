import { and, asc, eq, ne, sql } from 'drizzle-orm';

import {
  type AuthenticatedUser,
  type LocalSessionSnapshot,
  type OrganizationMembership,
} from '@/features/auth/domain/entities';
import { type LocalSessionRepository } from '@/features/auth/domain/ports';
import { createUuidV7 } from '@/shared/domain/ids';
import { type LocalDrizzleDb } from '@/shared/infrastructure/db/client';
import {
  categories,
  customerCollections,
  customers,
  financeEntries,
  inventoryBalances,
  localSessionContext,
  organizationMembers,
  organizations,
  products,
  productSuppliers,
  purchaseOrderItems,
  purchaseOrders,
  purchasePriceHistory,
  saleItems,
  salePayments,
  sales,
  stockMovements,
  supplierPayments,
  suppliers,
  syncOutbox,
} from '@/shared/infrastructure/db/schema';

const SESSION_SINGLETON_ID = 'current';

export class DrizzleLocalSessionRepository implements LocalSessionRepository {
  private readonly db: LocalDrizzleDb;
  private readonly now: () => number;

  constructor(db: LocalDrizzleDb, now: () => number = Date.now) {
    this.db = db;
    this.now = now;
  }

  readSessionSnapshot(userId: string): LocalSessionSnapshot | null {
    const contextRow = this.db
      .select()
      .from(localSessionContext)
      .where(eq(localSessionContext.id, SESSION_SINGLETON_ID))
      .get();

    if (!contextRow || contextRow.userId !== userId) {
      return null;
    }

    const joined = this.db
      .select({
        member: organizationMembers,
        org: organizations,
      })
      .from(organizationMembers)
      .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
      .where(
        and(
          eq(organizationMembers.userId, userId),
          eq(organizationMembers.status, 'active'),
        ),
      )
      .orderBy(asc(organizationMembers.createdAt))
      .all();

    const memberships: OrganizationMembership[] = joined.map(({ member, org }) => ({
      id: member.id,
      organizationId: member.organizationId,
      userId: member.userId,
      role: member.role,
      status: member.status,
      createdAt: member.createdAt,
      updatedAt: member.updatedAt,
      organization: {
        id: org.id,
        name: org.name,
        taxOffice: org.taxOffice,
        taxNumber: org.taxNumber,
        currency: org.currency,
        timezone: org.timezone,
        createdAt: org.createdAt,
        updatedAt: org.updatedAt,
      },
    }));

    return {
      userId: contextRow.userId,
      userEmail: contextRow.userEmail,
      activeOrganizationId: contextRow.activeOrganizationId,
      activeRole: contextRow.activeRole,
      deviceId: contextRow.deviceId,
      memberships,
    };
  }

  saveSessionSnapshot(params: {
    readonly user: AuthenticatedUser;
    readonly memberships: readonly OrganizationMembership[];
    readonly preferredOrganizationId?: string | null;
  }): LocalSessionSnapshot {
    const nowMs = this.now();

    return this.db.transaction((tx) => {
      const existingContext = tx
        .select()
        .from(localSessionContext)
        .where(eq(localSessionContext.id, SESSION_SINGLETON_ID))
        .get();

      const deviceId = existingContext?.deviceId ?? createUuidV7(nowMs);

      for (const membership of params.memberships) {
        const org = membership.organization;
        tx.insert(organizations)
          .values({
            id: org.id,
            name: org.name,
            taxOffice: org.taxOffice,
            taxNumber: org.taxNumber,
            currency: org.currency,
            timezone: org.timezone,
            createdAt: org.createdAt,
            updatedAt: org.updatedAt,
          })
          .onConflictDoUpdate({
            target: organizations.id,
            set: {
              name: org.name,
              taxOffice: org.taxOffice,
              taxNumber: org.taxNumber,
              currency: org.currency,
              timezone: org.timezone,
              updatedAt: org.updatedAt,
            },
          })
          .run();

        tx.insert(organizationMembers)
          .values({
            id: membership.id,
            organizationId: membership.organizationId,
            userId: membership.userId,
            role: membership.role,
            status: membership.status,
            createdAt: membership.createdAt,
            updatedAt: membership.updatedAt,
          })
          .onConflictDoUpdate({
            target: [organizationMembers.organizationId, organizationMembers.userId],
            set: {
              id: membership.id,
              role: membership.role,
              status: membership.status,
              updatedAt: membership.updatedAt,
            },
          })
          .run();
      }

      const activeMemberships = params.memberships.filter((m) => m.status === 'active');
      const preferredId =
        params.preferredOrganizationId ?? existingContext?.activeOrganizationId ?? null;
      const selected =
        activeMemberships.find((m) => m.organizationId === preferredId) ??
        activeMemberships[0] ??
        null;

      tx.insert(localSessionContext)
        .values({
          id: SESSION_SINGLETON_ID,
          userId: params.user.id,
          userEmail: params.user.email || null,
          activeOrganizationId: selected?.organizationId ?? null,
          activeRole: selected?.role ?? null,
          deviceId,
          updatedAt: nowMs,
        })
        .onConflictDoUpdate({
          target: localSessionContext.id,
          set: {
            userId: params.user.id,
            userEmail: params.user.email || null,
            activeOrganizationId: selected?.organizationId ?? null,
            activeRole: selected?.role ?? null,
            updatedAt: nowMs,
          },
        })
        .run();

      return {
        userId: params.user.id,
        userEmail: params.user.email || null,
        activeOrganizationId: selected?.organizationId ?? null,
        activeRole: selected?.role ?? null,
        deviceId,
        memberships: activeMemberships,
      };
    });
  }

  setActiveOrganization(userId: string, organizationId: string): LocalSessionSnapshot {
    const current = this.readSessionSnapshot(userId);
    if (!current) {
      throw new Error('Yerel oturum bilgisi bulunamadı.');
    }
    const target = current.memberships.find((m) => m.organizationId === organizationId);
    if (!target) {
      throw new Error('Seçilen işletmeye erişim yetkiniz bulunmuyor.');
    }

    const nowMs = this.now();
    this.db
      .update(localSessionContext)
      .set({
        activeOrganizationId: target.organizationId,
        activeRole: target.role,
        updatedAt: nowMs,
      })
      .where(eq(localSessionContext.id, SESSION_SINGLETON_ID))
      .run();

    return {
      ...current,
      activeOrganizationId: target.organizationId,
      activeRole: target.role,
    };
  }

  countUnsyncedOutboxRows(): number {
    const row = this.db
      .select({ count: sql<number>`count(*)` })
      .from(syncOutbox)
      .where(ne(syncOutbox.status, 'synced'))
      .get();
    return Number(row?.count ?? 0);
  }

  purgeAllTenantData(): void {
    this.db.transaction((tx) => {
      tx.delete(financeEntries).run();
      tx.delete(customerCollections).run();
      tx.delete(supplierPayments).run();
      tx.delete(purchasePriceHistory).run();
      tx.delete(purchaseOrderItems).run();
      tx.delete(purchaseOrders).run();
      tx.delete(productSuppliers).run();
      tx.delete(suppliers).run();
      tx.delete(salePayments).run();
      tx.delete(saleItems).run();
      tx.delete(sales).run();
      tx.delete(customers).run();
      tx.delete(stockMovements).run();
      tx.delete(inventoryBalances).run();
      tx.delete(products).run();
      tx.delete(categories).run();
      tx.delete(localSessionContext).run();
      tx.delete(syncOutbox).run();
      tx.delete(organizationMembers).run();
      tx.delete(organizations).run();
    });
  }
}
