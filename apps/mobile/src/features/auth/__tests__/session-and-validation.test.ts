import {
  type AuthenticatedUser,
  type AuthGateway,
  createAuthSessionStore,
  createBusinessSchema,
  type OrganizationMembership,
  signInSchema,
  signUpSchema,
} from '@/features/auth';
import { DrizzleLocalSessionRepository } from '@/features/auth/infrastructure/drizzle-local-session-repository';
import { DrizzleSyncOutboxRepository } from '@/features/sync';
import { createUuidV7 } from '@/shared/domain/ids';
import { createInMemoryTestDatabase } from '@/shared/infrastructure/db/__tests__/node-sqlite-test-adapter';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';

class FakeAuthGateway implements AuthGateway {
  currentUser: AuthenticatedUser | null = null;
  memberships: OrganizationMembership[] = [];
  offlineMode = false;

  async getCurrentUser(): Promise<AuthenticatedUser | null> {
    return this.currentUser;
  }

  async signIn(credentials: { email: string; password: string }): Promise<AuthenticatedUser> {
    const user: AuthenticatedUser = {
      id: 'user-owner-1',
      email: credentials.email,
      fullName: 'Ahmet Yılmaz',
    };
    this.currentUser = user;
    return user;
  }

  async signInWithGoogle(): Promise<AuthenticatedUser | null> {
    return null;
  }

  async signUp(credentials: { fullName: string; email: string; password: string }) {
    const user: AuthenticatedUser = {
      id: 'user-owner-1',
      email: credentials.email,
      fullName: credentials.fullName,
    };
    this.currentUser = user;
    return { kind: 'authenticated' as const, user };
  }

  async signOut(): Promise<void> {
    this.currentUser = null;
  }

  async listActiveMemberships(): Promise<OrganizationMembership[]> {
    if (this.offlineMode) {
      throw new Error('Sunucuya bağlanılamadı.');
    }
    return this.memberships;
  }

  async createOrganizationWithOwner(input: {
    name: string;
    taxOffice: string | null;
    taxNumber: string | null;
  }): Promise<OrganizationMembership> {
    if (!this.currentUser) {
      throw new Error('UNAUTHENTICATED');
    }
    const orgId = createUuidV7();
    const nowMs = Date.now();
    const created: OrganizationMembership = {
      id: createUuidV7(),
      organizationId: orgId,
      userId: this.currentUser.id,
      role: 'owner',
      status: 'active',
      createdAt: nowMs,
      updatedAt: nowMs,
      organization: {
        id: orgId,
        name: input.name,
        taxOffice: input.taxOffice,
        taxNumber: input.taxNumber,
        currency: 'TRY',
        timezone: 'Europe/Istanbul',
        createdAt: nowMs,
        updatedAt: nowMs,
      },
    };
    this.memberships.push(created);
    return created;
  }

  subscribeAuthChanges(): () => void {
    return () => undefined;
  }
}

describe('Auth Validation, Onboarding & Offline Session Persistence', () => {
  it('validates Turkish Sign In, Sign Up, and Create Business forms with Zod', () => {
    expect(signInSchema.safeParse({ email: 'bozuk', password: '123' }).success).toBe(false);
    expect(
      signInSchema.safeParse({ email: 'kasa@market.com', password: 'secretPassword' }).success,
    ).toBe(true);

    const mismatch = signUpSchema.safeParse({
      fullName: 'Ahmet Yılmaz',
      email: 'ahmet@market.com',
      password: 'password123',
      confirmPassword: 'password999',
    });
    expect(mismatch.success).toBe(false);

    expect(
      createBusinessSchema.safeParse({
        name: 'Bereket Market',
        taxOffice: 'Kadıköy',
        taxNumber: '12345', // invalid length (must be empty or 10..11 digits)
      }).success,
    ).toBe(false);

    expect(
      createBusinessSchema.safeParse({
        name: 'Bereket Market',
        taxOffice: 'Kadıköy',
        taxNumber: '1234567890',
      }).success,
    ).toBe(true);
  });

  it('completes register -> create business -> offline app reopen -> safe sign-out & tenant purge', async () => {
    const handle = createInMemoryTestDatabase();
    try {
      await runStartupMigrations({ sqlite: handle.sqlite, db: handle.db });

      const gateway = new FakeAuthGateway();
      const localRepo = new DrizzleLocalSessionRepository(handle.db);
      const outboxRepo = new DrizzleSyncOutboxRepository(handle.db);
      const store1 = createAuthSessionStore({
        authGateway: gateway,
        localSessionRepo: localRepo,
      });

      await store1.getState().hydrate();
      expect(store1.getState().stage).toBe('unauthenticated');

      const signUpResult = await store1.getState().signUp({
        fullName: 'Ahmet Yılmaz',
        email: 'ahmet@bereket.test',
        password: 'password123',
      });
      expect(signUpResult?.kind).toBe('authenticated');
      expect(store1.getState().stage).toBe('needs_organization');

      const created = await store1.getState().createBusiness({
        name: 'Bereket Market',
        taxOffice: 'Kadıköy',
        taxNumber: '1234567890',
      });
      expect(created).toBe(true);
      expect(store1.getState().stage).toBe('authenticated');
      const orgId = store1.getState().activeOrganizationId;
      expect(orgId).toBeTruthy();
      expect(store1.getState().activeRole).toBe('owner');

      // Simulate cold app restart while completely OFFLINE:
      // session stays signed in and hydrates active business from local SQLite!
      gateway.offlineMode = true;
      const store2 = createAuthSessionStore({
        authGateway: gateway,
        localSessionRepo: new DrizzleLocalSessionRepository(handle.db),
      });
      await store2.getState().hydrate();
      expect(store2.getState().stage).toBe('authenticated');
      expect(store2.getState().activeOrganizationId).toBe(orgId);
      expect(store2.getState().activeOrganization?.name).toBe('Bereket Market');

      // Enqueue an unsynced offline sale: sign-out MUST refuse to wipe unsynced data!
      if (!orgId) {
        throw new Error('Expected active orgId');
      }
      const outboxRow = outboxRepo.enqueue({
        operationId: createUuidV7(),
        organizationId: orgId,
        aggregateType: 'sale',
        aggregateId: 'sale-offline-1',
        operationType: 'sale.completed',
        payload: { grandTotalMinor: 7500, currency: 'TRY' },
      });

      const blockedSignOut = await store2.getState().signOut();
      expect(blockedSignOut).toBe(false);
      expect(store2.getState().stage).toBe('authenticated');
      expect(store2.getState().errorMessage).toContain('senkronizasyon');

      // Once outbox row is synced, sign-out succeeds and purges all local tenant rows.
      outboxRepo.markSynced(outboxRow.id);
      const cleanSignOut = await store2.getState().signOut();
      expect(cleanSignOut).toBe(true);
      expect(store2.getState().stage).toBe('unauthenticated');
      expect(localRepo.readSessionSnapshot('user-owner-1')).toBeNull();
    } finally {
      handle.close();
    }
  });
});
