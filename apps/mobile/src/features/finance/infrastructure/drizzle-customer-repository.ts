import { and, asc, desc, eq, isNull } from 'drizzle-orm';

import {
  computeCustomerReceivablesBalance,
  type AnalyticsSalePaymentRow,
  type AnalyticsSaleRow,
} from '@/features/finance/domain/analytics';
import {
  type CustomerCollectionRecord,
  type CustomerRecord,
  type CustomerWithBalance,
} from '@/features/finance/domain/entities';
import {
  type CustomerRepository,
  type RecordCustomerCollectionInput,
  type SaveCustomerInput,
} from '@/features/finance/domain/ports';
import { createUuidV7 } from '@/shared/domain/ids';
import { type LocalDrizzleDb } from '@/shared/infrastructure/db/client';
import {
  customerCollections,
  customers,
  salePayments,
  sales,
  syncOutbox,
} from '@/shared/infrastructure/db/schema';

function mapCustomer(row: typeof customers.$inferSelect): CustomerRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    name: row.name,
    phone: row.phone,
    note: row.note,
    isArchived: row.isArchived,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapCollection(row: typeof customerCollections.$inferSelect): CustomerCollectionRecord {
  return {
    id: row.id,
    organizationId: row.organizationId,
    customerId: row.customerId,
    saleId: row.saleId,
    amountMinor: row.amountMinor,
    method: row.method,
    note: row.note,
    collectedAt: row.collectedAt,
    createdBy: row.createdBy,
    createdAt: row.createdAt,
  };
}

export class DrizzleCustomerRepository implements CustomerRepository {
  private readonly db: LocalDrizzleDb;
  private readonly now: () => number;

  constructor(db: LocalDrizzleDb, now: () => number = Date.now) {
    this.db = db;
    this.now = now;
  }

  private reconcileOrphanCreditSales(organizationId: string): void {
    const orphanSales = this.db
      .select()
      .from(sales)
      .where(
        and(
          eq(sales.organizationId, organizationId),
          eq(sales.paymentMethod, 'credit'),
          isNull(sales.customerId),
        ),
      )
      .all();

    if (orphanSales.length === 0) {
      return;
    }

    const nowMs = this.now();
    this.db.transaction((tx) => {
      const existingCustomers = tx
        .select()
        .from(customers)
        .where(eq(customers.organizationId, organizationId))
        .all();

      const byName = new Map(
        existingCustomers.map((c) => [c.name.trim().toLocaleLowerCase('tr-TR'), c]),
      );

      for (const sale of orphanSales) {
        const displayName = sale.customerName?.trim() || 'Genel Veresiye Müşterisi';
        const key = displayName.toLocaleLowerCase('tr-TR');
        let customer = byName.get(key);

        if (!customer) {
          const newId = createUuidV7(nowMs);
          customer = {
            id: newId,
            organizationId,
            name: displayName,
            phone: null,
            note: null,
            isArchived: false,
            createdAt: nowMs,
            updatedAt: nowMs,
          };
          tx.insert(customers).values(customer).run();
          tx.insert(syncOutbox)
            .values({
              id: createUuidV7(nowMs),
              operationId: createUuidV7(nowMs),
              organizationId,
              aggregateType: 'customer',
              aggregateId: newId,
              operationType: 'customer.upsert',
              payloadJson: JSON.stringify(customer),
              status: 'pending',
              retryCount: 0,
              nextRetryAt: null,
              lastError: null,
              createdAt: nowMs,
              updatedAt: nowMs,
            })
            .run();
          byName.set(key, customer);
        }

        tx.update(sales)
          .set({ customerId: customer.id, customerName: customer.name })
          .where(and(eq(sales.organizationId, organizationId), eq(sales.id, sale.id)))
          .run();
      }
    });
  }

  listCustomersWithBalances(
    organizationId: string,
    options?: { includeArchived?: boolean; search?: string },
  ): CustomerWithBalance[] {
    this.reconcileOrphanCreditSales(organizationId);
    const customerRows = this.db
      .select()
      .from(customers)
      .where(
        options?.includeArchived
          ? eq(customers.organizationId, organizationId)
          : and(eq(customers.organizationId, organizationId), eq(customers.isArchived, false)),
      )
      .orderBy(asc(customers.name))
      .all();

    const search = options?.search?.trim().toLocaleLowerCase('tr-TR') ?? '';
    const filtered = search
      ? customerRows.filter(
          (row) =>
            row.name.toLocaleLowerCase('tr-TR').includes(search) ||
            (row.phone ?? '').toLocaleLowerCase('tr-TR').includes(search),
        )
      : customerRows;

    const saleRows: AnalyticsSaleRow[] = this.db
      .select({
        id: sales.id,
        status: sales.status,
        totalMinor: sales.totalMinor,
        paymentMethod: sales.paymentMethod,
        customerId: sales.customerId,
        createdAt: sales.createdAt,
      })
      .from(sales)
      .where(eq(sales.organizationId, organizationId))
      .all();

    const paymentRows: AnalyticsSalePaymentRow[] = this.db
      .select({
        saleId: salePayments.saleId,
        method: salePayments.method,
        amountMinor: salePayments.amountMinor,
      })
      .from(salePayments)
      .where(eq(salePayments.organizationId, organizationId))
      .all();

    const collectionRows = this.db
      .select()
      .from(customerCollections)
      .where(eq(customerCollections.organizationId, organizationId))
      .all()
      .map(mapCollection);

    return filtered.map((row) => {
      const balance = computeCustomerReceivablesBalance({
        customerId: row.id,
        sales: saleRows,
        payments: paymentRows,
        collections: collectionRows,
      });
      return {
        customer: mapCustomer(row),
        ...balance,
      };
    });
  }

  getCustomerWithBalance(organizationId: string, customerId: string): CustomerWithBalance | null {
    const row = this.db
      .select()
      .from(customers)
      .where(and(eq(customers.organizationId, organizationId), eq(customers.id, customerId)))
      .get();

    if (!row) {
      return null;
    }

    const saleRows: AnalyticsSaleRow[] = this.db
      .select({
        id: sales.id,
        status: sales.status,
        totalMinor: sales.totalMinor,
        paymentMethod: sales.paymentMethod,
        customerId: sales.customerId,
        createdAt: sales.createdAt,
      })
      .from(sales)
      .where(and(eq(sales.organizationId, organizationId), eq(sales.customerId, customerId)))
      .all();

    const paymentRows: AnalyticsSalePaymentRow[] = this.db
      .select({
        saleId: salePayments.saleId,
        method: salePayments.method,
        amountMinor: salePayments.amountMinor,
      })
      .from(salePayments)
      .where(eq(salePayments.organizationId, organizationId))
      .all();

    const collections = this.listCustomerCollections(organizationId, customerId);
    const balance = computeCustomerReceivablesBalance({
      customerId,
      sales: saleRows,
      payments: paymentRows,
      collections,
    });

    return {
      customer: mapCustomer(row),
      ...balance,
    };
  }

  listCustomerCollections(organizationId: string, customerId: string): CustomerCollectionRecord[] {
    return this.db
      .select()
      .from(customerCollections)
      .where(
        and(
          eq(customerCollections.organizationId, organizationId),
          eq(customerCollections.customerId, customerId),
        ),
      )
      .orderBy(desc(customerCollections.collectedAt))
      .all()
      .map(mapCollection);
  }

  saveCustomer(input: SaveCustomerInput): CustomerRecord {
    const trimmedName = input.name.trim();
    if (!trimmedName) {
      throw new Error('Müşteri adı boş bırakılamaz.');
    }

    const nowMs = this.now();
    const customerId = input.id ?? createUuidV7(nowMs);

    return this.db.transaction((tx) => {
      const existing = input.id
        ? tx
            .select()
            .from(customers)
            .where(
              and(eq(customers.organizationId, input.organizationId), eq(customers.id, input.id)),
            )
            .get()
        : undefined;

      const record: CustomerRecord = {
        id: customerId,
        organizationId: input.organizationId,
        name: trimmedName,
        phone: input.phone?.trim() || null,
        note: input.note?.trim() || null,
        isArchived: existing?.isArchived ?? false,
        createdAt: existing?.createdAt ?? nowMs,
        updatedAt: nowMs,
      };

      if (existing) {
        tx.update(customers)
          .set({
            name: record.name,
            phone: record.phone,
            note: record.note,
            updatedAt: record.updatedAt,
          })
          .where(
            and(eq(customers.organizationId, input.organizationId), eq(customers.id, customerId)),
          )
          .run();
      } else {
        tx.insert(customers).values(record).run();
      }

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId: input.organizationId,
          aggregateType: 'customer',
          aggregateId: customerId,
          operationType: 'customer.upsert',
          payloadJson: JSON.stringify(record),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: null,
          lastError: null,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run();

      return record;
    });
  }

  setCustomerArchived(organizationId: string, customerId: string, isArchived: boolean): void {
    const nowMs = this.now();
    this.db.transaction((tx) => {
      const existing = tx
        .select()
        .from(customers)
        .where(and(eq(customers.organizationId, organizationId), eq(customers.id, customerId)))
        .get();
      if (!existing) {
        throw new Error('Müşteri bulunamadı.');
      }

      tx.update(customers)
        .set({ isArchived, updatedAt: nowMs })
        .where(and(eq(customers.organizationId, organizationId), eq(customers.id, customerId)))
        .run();

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId,
          aggregateType: 'customer',
          aggregateId: customerId,
          operationType: 'customer.archive',
          payloadJson: JSON.stringify({ id: customerId, isArchived, updatedAt: nowMs }),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: null,
          lastError: null,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run();
    });
  }

  recordCollection(input: RecordCustomerCollectionInput): CustomerCollectionRecord {
    if (input.amountMinor <= 0) {
      throw new Error('Tahsilat tutarı sıfırdan büyük olmalıdır.');
    }

    const nowMs = this.now();
    const collectedAt = input.collectedAt ?? nowMs;
    const collectionId = createUuidV7(nowMs);

    return this.db.transaction((tx) => {
      const customerRow = tx
        .select({ id: customers.id })
        .from(customers)
        .where(
          and(
            eq(customers.organizationId, input.organizationId),
            eq(customers.id, input.customerId),
          ),
        )
        .get();
      if (!customerRow) {
        throw new Error('Tahsilat yapılacak müşteri bulunamadı.');
      }

      const record: CustomerCollectionRecord = {
        id: collectionId,
        organizationId: input.organizationId,
        customerId: input.customerId,
        saleId: input.saleId ?? null,
        amountMinor: input.amountMinor,
        method: input.method,
        note: input.note?.trim() || null,
        collectedAt,
        createdBy: input.createdBy ?? null,
        createdAt: nowMs,
      };

      tx.insert(customerCollections).values(record).run();

      tx.insert(syncOutbox)
        .values({
          id: createUuidV7(nowMs),
          operationId: createUuidV7(nowMs),
          organizationId: input.organizationId,
          aggregateType: 'customer_collection',
          aggregateId: collectionId,
          operationType: 'customer.collection',
          payloadJson: JSON.stringify(record),
          status: 'pending',
          retryCount: 0,
          nextRetryAt: null,
          lastError: null,
          createdAt: nowMs,
          updatedAt: nowMs,
        })
        .run();

      return record;
    });
  }
}
