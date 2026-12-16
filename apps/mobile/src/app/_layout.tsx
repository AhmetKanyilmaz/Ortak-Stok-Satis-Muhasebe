import '@/global.css';

import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
} from '@expo-google-fonts/inter';
import { JetBrainsMono_600SemiBold } from '@expo-google-fonts/jetbrains-mono';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useRouter,
  useSegments,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  type AiAssistantGateway,
  AiProvider,
  buildLocalDeterministicReply,
  SupabaseAiGateway,
} from '@/features/ai';
import {
  AuthSessionProvider,
  type AuthStore,
  createAuthSessionStore,
  MigrationRecoveryScreen,
  useAuthSession,
} from '@/features/auth';
import { DrizzleLocalSessionRepository } from '@/features/auth/infrastructure/drizzle-local-session-repository';
import { SupabaseAuthGateway } from '@/features/auth/infrastructure/supabase-auth-gateway';
import {
  CatalogProvider,
  type CatalogRepositories,
  DrizzleCategoryRepository,
  DrizzleProductRepository,
} from '@/features/catalog';
import {
  type CustomerRepository,
  FinanceProvider,
  type FinanceRepository,
} from '@/features/finance';
import { DrizzleCustomerRepository } from '@/features/finance/infrastructure/drizzle-customer-repository';
import { DrizzleFinanceRepository } from '@/features/finance/infrastructure/drizzle-finance-repository';
import {
  DrizzleInventoryRepository,
  InventoryProvider,
  type InventoryRepository,
} from '@/features/inventory';
import {
  type CartStore,
  createCartStore,
  DrizzlePosRepository,
  PosProvider,
  type PosRepository,
} from '@/features/pos';
import {
  DrizzlePurchaseOrderRepository,
  DrizzleSupplierRepository,
  SupplierProvider,
  type SupplierRepositories,
} from '@/features/suppliers';
import {
  DrizzleSyncOutboxRepository,
  SupabaseSyncTransport,
  SyncEngine,
  type SyncOutboxRepository,
  SyncProvider,
} from '@/features/sync';
import { createPreMigrationSqliteBackup } from '@/shared/infrastructure/db/backup';
import { getOrOpenLocalDatabase } from '@/shared/infrastructure/db/client';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';
import { getSupabaseClient } from '@/shared/infrastructure/supabase/client';
import { Text } from '@/shared/ui/text';

void SplashScreen.preventAutoHideAsync();

type BootState =
  | { readonly kind: 'migrating' }
  | {
      readonly kind: 'migration_failed';
      readonly diagnosticCode: string;
      readonly isRetrying: boolean;
    }
  | {
      readonly kind: 'ready';
      readonly authStore: AuthStore;
      readonly catalogRepositories: CatalogRepositories;
      readonly inventoryRepository: InventoryRepository;
      readonly posRepository: PosRepository;
      readonly cartStore: CartStore;
      readonly supplierRepositories: SupplierRepositories;
      readonly customerRepository: CustomerRepository;
      readonly financeRepository: FinanceRepository;
      readonly aiGateway: AiAssistantGateway;
      readonly syncEngine: SyncEngine;
      readonly outboxRepo: SyncOutboxRepository;
    };

function StartupLoadingGate({ label }: { readonly label: string }) {
  return (
    <View className="flex-1 items-center justify-center bg-surface px-6">
      <ActivityIndicator size="large" />
      <Text variant="body" muted className="mt-4 text-center">
        {label}
      </Text>
    </View>
  );
}

function RootNavigationGuard() {
  const stage = useAuthSession((s) => s.stage);
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (stage === 'hydrating') {
      return;
    }

    const rootSegment = segments[0];
    const inAuthGroup = rootSegment === '(auth)';
    const inOnboarding = rootSegment === 'onboarding';

    if (stage === 'unauthenticated' && !inAuthGroup) {
      router.replace('/(auth)/sign-in');
      return;
    }

    if (stage === 'needs_organization' && !inOnboarding) {
      router.replace('/onboarding/create-business');
      return;
    }

    if (stage === 'authenticated' && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [router, segments, stage]);

  if (stage === 'hydrating') {
    return <StartupLoadingGate label="Oturum doğrulanıyor..." />;
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(auth)" />
      <Stack.Screen name="onboarding/create-business" />
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="products/form" />
      <Stack.Screen name="products/scan" />
      <Stack.Screen name="inventory/movements" />
      <Stack.Screen name="sales/history" />
      <Stack.Screen name="sales/[saleId]" />
      <Stack.Screen name="suppliers/index" />
      <Stack.Screen name="suppliers/form" />
      <Stack.Screen name="suppliers/[supplierId]" />
      <Stack.Screen name="suppliers/orders" />
      <Stack.Screen name="suppliers/orders/[orderId]" />
      <Stack.Screen name="finance/index" />
      <Stack.Screen name="customers/index" />
      <Stack.Screen name="customers/[customerId]" />
      <Stack.Screen name="ai/index" />
      <Stack.Screen name="sync/index" />
    </Stack>
  );
}

async function performApplicationBoot(): Promise<BootState> {
  try {
    const { sqlite, db } = getOrOpenLocalDatabase();
    const migrationResult = await runStartupMigrations({
      sqlite,
      db,
      onBeforePendingMigrationBackup: () => {
        createPreMigrationSqliteBackup(sqlite);
      },
    });

    if (migrationResult.status === 'failed') {
      await SplashScreen.hideAsync();
      return {
        kind: 'migration_failed',
        diagnosticCode: migrationResult.diagnosticCode,
        isRetrying: false,
      };
    }

    const supabaseClient = getSupabaseClient();
    const authGateway = new SupabaseAuthGateway(supabaseClient);
    const localSessionRepo = new DrizzleLocalSessionRepository(db);
    const authStore = createAuthSessionStore({
      authGateway,
      localSessionRepo,
    });
    const catalogRepositories: CatalogRepositories = {
      categoryRepo: new DrizzleCategoryRepository(db),
      productRepo: new DrizzleProductRepository(db),
    };
    const inventoryRepository: InventoryRepository = new DrizzleInventoryRepository(db);
    const posRepository: PosRepository = new DrizzlePosRepository(db);
    const cartStore = createCartStore();
    const supplierRepositories: SupplierRepositories = {
      supplierRepo: new DrizzleSupplierRepository(db),
      purchaseOrderRepo: new DrizzlePurchaseOrderRepository(db),
    };
    const customerRepository: CustomerRepository = new DrizzleCustomerRepository(db);
    const financeRepository: FinanceRepository = new DrizzleFinanceRepository(db);
    const aiGateway: AiAssistantGateway = new SupabaseAiGateway(supabaseClient, (input) =>
      buildLocalDeterministicReply(input.organizationId, input.question, {
        financeRepository,
        customerRepository,
        productRepository: catalogRepositories.productRepo,
        inventoryRepository,
        supplierRepository: supplierRepositories.supplierRepo,
      }),
    );
    const outboxRepo: SyncOutboxRepository = new DrizzleSyncOutboxRepository(db);
    const syncEngine = new SyncEngine({
      outboxRepo,
      transport: new SupabaseSyncTransport(supabaseClient),
    });

    await SplashScreen.hideAsync();
    void authStore.getState().hydrate();
    return {
      kind: 'ready',
      authStore,
      catalogRepositories,
      inventoryRepository,
      posRepository,
      cartStore,
      supplierRepositories,
      customerRepository,
      financeRepository,
      aiGateway,
      syncEngine,
      outboxRepo,
    };
  } catch (error) {
    const code = error instanceof Error ? error.name : 'BOOT_INITIALIZATION_ERROR';
    await SplashScreen.hideAsync();
    return {
      kind: 'migration_failed',
      diagnosticCode: code,
      isRetrying: false,
    };
  }
}

/**
 * Composition root (docs/ARCHITECTURE.md §1–§2).
 * Enforces the exact boot sequence:
 *  1. Open SQLite (WAL + foreign_keys=ON)
 *  2. Backup if pending + apply migrations + foreign_key_check + outbox crash recovery
 *  3. Hydrate SecureStore + local SQLite session
 *  4. Mount guarded navigation routes
 */
export default function RootLayout() {
  const colorScheme = useColorScheme();
  useFonts({
    PlusJakartaSans_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    JetBrainsMono_600SemiBold,
  });
  const [bootState, setBootState] = useState<BootState>({ kind: 'migrating' });
  const [bootAttempt, setBootAttempt] = useState(0);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, retry: 2 },
        },
      }),
  );

  useEffect(() => {
    let mounted = true;
    void performApplicationBoot().then((nextState) => {
      if (mounted) {
        setBootState(nextState);
      }
    });
    return () => {
      mounted = false;
    };
  }, [bootAttempt]);

  const handleRetryMigration = useCallback(() => {
    setBootState((prev) =>
      prev.kind === 'migration_failed'
        ? { ...prev, isRetrying: true }
        : { kind: 'migrating' },
    );
    setBootAttempt((n) => n + 1);
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
            {bootState.kind === 'migrating' ? (
              <StartupLoadingGate label="Yerel veritabanı hazırlanıyor..." />
            ) : bootState.kind === 'migration_failed' ? (
              <MigrationRecoveryScreen
                diagnosticCode={bootState.diagnosticCode}
                isRetrying={bootState.isRetrying}
                onRetry={handleRetryMigration}
              />
            ) : (
              <AuthSessionProvider store={bootState.authStore}>
                <CatalogProvider repositories={bootState.catalogRepositories}>
                  <InventoryProvider repository={bootState.inventoryRepository}>
                    <PosProvider
                      repository={bootState.posRepository}
                      cartStore={bootState.cartStore}>
                      <SupplierProvider repositories={bootState.supplierRepositories}>
                        <FinanceProvider
                          customerRepository={bootState.customerRepository}
                          financeRepository={bootState.financeRepository}>
                          <AiProvider gateway={bootState.aiGateway}>
                            <SyncProvider
                              syncEngine={bootState.syncEngine}
                              outboxRepo={bootState.outboxRepo}>
                              <RootNavigationGuard />
                            </SyncProvider>
                          </AiProvider>
                        </FinanceProvider>
                      </SupplierProvider>
                    </PosProvider>
                  </InventoryProvider>
                </CatalogProvider>
              </AuthSessionProvider>
            )}
          </ThemeProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
