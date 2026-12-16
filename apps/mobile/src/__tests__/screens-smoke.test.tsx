import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import React from 'react';

import DashboardScreen from '@/app/(tabs)/index';
import { AiAssistantScreen, AiProvider, buildLocalDeterministicReply, SupabaseAiGateway } from '@/features/ai';
import { AuthSessionProvider, createAuthSessionStore, type AuthGateway } from '@/features/auth';
import { DrizzleLocalSessionRepository } from '@/features/auth/infrastructure/drizzle-local-session-repository';
import { CatalogProvider, ProductsListScreen } from '@/features/catalog';
import { DrizzleCategoryRepository } from '@/features/catalog/infrastructure/drizzle-category-repository';
import { DrizzleProductRepository } from '@/features/catalog/infrastructure/drizzle-product-repository';
import { CustomersScreen, FinanceProvider, FinanceScreen, ReportsScreen } from '@/features/finance';
import { DrizzleCustomerRepository } from '@/features/finance/infrastructure/drizzle-customer-repository';
import { DrizzleFinanceRepository } from '@/features/finance/infrastructure/drizzle-finance-repository';
import { InventoryProvider } from '@/features/inventory';
import { DrizzleInventoryRepository } from '@/features/inventory/infrastructure/drizzle-inventory-repository';
import { createCartStore, PosProvider, PosSaleScreen } from '@/features/pos';
import { DrizzlePosRepository } from '@/features/pos/infrastructure/drizzle-pos-repository';
import { SupplierProvider } from '@/features/suppliers';
import { DrizzlePurchaseOrderRepository } from '@/features/suppliers/infrastructure/drizzle-purchase-order-repository';
import { DrizzleSupplierRepository } from '@/features/suppliers/infrastructure/drizzle-supplier-repository';
import { DrizzleSyncOutboxRepository, SyncEngine, SyncProvider } from '@/features/sync';
import { createInMemoryTestDatabase } from '@/shared/infrastructure/db/__tests__/node-sqlite-test-adapter';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';
import { organizations } from '@/shared/infrastructure/db/schema';

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
  }),
  useFocusEffect: (cb: () => void) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ReactRef = require('react') as typeof import('react');
    ReactRef.useEffect(() => {
      cb();
    }, [cb]);
  },
  useLocalSearchParams: () => ({}),
}));

jest.mock('react-native-safe-area-context', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native') as typeof import('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 24, left: 0 }),
  };
});

jest.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [{ granted: false, canAskAgain: true }, jest.fn(), jest.fn()],
}));

describe('Ortak Core Screens Render & Regression Smoke Tests', () => {
  const orgId = '01950000-0000-7000-8000-000000000888';

  async function buildWrapper() {
    const handle = createInMemoryTestDatabase();
    const { sqlite, db } = handle;
    await runStartupMigrations({ sqlite, db });

    const nowMs = Date.now();
    db.insert(organizations)
      .values({
        id: orgId,
        name: 'Ortak Smoke Market',
        taxOffice: null,
        taxNumber: null,
        currency: 'TRY',
        timezone: 'Europe/Istanbul',
        createdAt: nowMs,
        updatedAt: nowMs,
      })
      .run();

    const mockAuthGateway: AuthGateway = {
      getCurrentUser: async () => null,
      signIn: async () => ({ id: 'user-1', email: 'demo@ortak.test', fullName: 'Demo' }),
      signInWithGoogle: async () => null,
      signUp: async () => ({
        kind: 'authenticated',
        user: { id: 'user-1', email: 'demo@ortak.test', fullName: 'Demo' },
      }),
      signOut: async () => undefined,
      listActiveMemberships: async () => [],
      createOrganizationWithOwner: async () => {
        throw new Error('unused');
      },
      subscribeAuthChanges: () => () => undefined,
    };

    const localSessionRepo = new DrizzleLocalSessionRepository(db);
    const activeOrg = {
      id: orgId,
      name: 'Ortak Smoke Market',
      taxOffice: null,
      taxNumber: null,
      currency: 'TRY',
      timezone: 'Europe/Istanbul',
      createdAt: nowMs,
      updatedAt: nowMs,
    };
    const memberships = [
      {
        id: 'mem-1',
        organizationId: orgId,
        userId: 'user-1',
        role: 'owner' as const,
        status: 'active' as const,
        createdAt: nowMs,
        updatedAt: nowMs,
        organization: activeOrg,
      },
    ];

    const authStore = createAuthSessionStore({
      authGateway: mockAuthGateway,
      localSessionRepo,
    });
    authStore.setState({
      stage: 'authenticated',
      user: { id: 'user-1', email: 'demo@ortak.test', fullName: 'Demo' },
      activeOrganizationId: orgId,
      activeRole: 'owner',
      memberships,
      activeOrganization: activeOrg,
    });

    const categoryRepo = new DrizzleCategoryRepository(db);
    const productRepo = new DrizzleProductRepository(db);
    const inventoryRepo = new DrizzleInventoryRepository(db);
    const posRepo = new DrizzlePosRepository(db);
    const cartStore = createCartStore();
    const supplierRepo = new DrizzleSupplierRepository(db);
    const purchaseOrderRepo = new DrizzlePurchaseOrderRepository(db);
    const customerRepo = new DrizzleCustomerRepository(db);
    const financeRepo = new DrizzleFinanceRepository(db);
    const outboxRepo = new DrizzleSyncOutboxRepository(db);
    const syncEngine = new SyncEngine({
      outboxRepo,
      transport: { pushOperation: async () => ({ kind: 'applied' }) },
    });
    const aiGateway = new SupabaseAiGateway(
      { auth: { getSession: async () => ({ data: { session: null } }) } } as never,
      (input) =>
        buildLocalDeterministicReply(input.organizationId, input.question, {
          financeRepository: financeRepo,
          customerRepository: customerRepo,
          productRepository: productRepo,
          inventoryRepository: inventoryRepo,
          supplierRepository: supplierRepo,
        }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    function Wrapper({ children }: { readonly children: React.ReactNode }) {
      return (
        <QueryClientProvider client={queryClient}>
          <AuthSessionProvider store={authStore}>
            <CatalogProvider repositories={{ categoryRepo, productRepo }}>
              <InventoryProvider repository={inventoryRepo}>
                <PosProvider repository={posRepo} cartStore={cartStore}>
                  <SupplierProvider repositories={{ supplierRepo, purchaseOrderRepo }}>
                    <FinanceProvider
                      customerRepository={customerRepo}
                      financeRepository={financeRepo}>
                      <AiProvider gateway={aiGateway}>
                        <SyncProvider syncEngine={syncEngine} outboxRepo={outboxRepo}>
                          {children}
                        </SyncProvider>
                      </AiProvider>
                    </FinanceProvider>
                  </SupplierProvider>
                </PosProvider>
              </InventoryProvider>
            </CatalogProvider>
          </AuthSessionProvider>
        </QueryClientProvider>
      );
    }

    return { Wrapper, close: () => handle.close() };
  }

  it('renders Panel, Ürünler, Satış, Müşteriler ve Veresiye, Finans, Raporlar, and Ortak Asistan cleanly', async () => {
    const { Wrapper, close } = await buildWrapper();
    try {
      const panel = await render(
        <Wrapper>
          <DashboardScreen />
        </Wrapper>,
      );
      expect(panel.getByText('Bugün Ciro')).toBeTruthy();
      expect(panel.getByText('Biten ve Kritik Stoklar')).toBeTruthy();

      const products = await render(
        <Wrapper>
          <ProductsListScreen />
        </Wrapper>,
      );
      expect(products.getByText('Ürünler')).toBeTruthy();

      const pos = await render(
        <Wrapper>
          <PosSaleScreen />
        </Wrapper>,
      );
      expect(pos.getByText('Hızlı Satış')).toBeTruthy();

      const customers = await render(
        <Wrapper>
          <CustomersScreen />
        </Wrapper>,
      );
      expect(customers.getByText('Müşteriler ve Veresiye')).toBeTruthy();

      const finance = await render(
        <Wrapper>
          <FinanceScreen />
        </Wrapper>,
      );
      expect(finance.getByText('Finans ve Kasa')).toBeTruthy();

      const reports = await render(
        <Wrapper>
          <ReportsScreen />
        </Wrapper>,
      );
      expect(reports.getByText('KDV Özeti (Tahmini)')).toBeTruthy();

      const assistant = await render(
        <Wrapper>
          <AiAssistantScreen />
        </Wrapper>,
      );
      expect(assistant.getAllByText('Ortak Asistan').length).toBeGreaterThan(0);
    } finally {
      close();
    }
  });
});
