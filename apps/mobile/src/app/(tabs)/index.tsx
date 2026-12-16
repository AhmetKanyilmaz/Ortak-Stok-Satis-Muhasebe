import { useCallback, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  AlertTriangle,
  ChevronRight,
  PackagePlus,
  Settings,
  Truck,
  Users,
  Wallet,
} from 'lucide-react-native';

import { useAuthSession } from '@/features/auth';
import {
  formatMinorMoneyTr,
  type Product,
  PRODUCT_UNIT_SHORT_TR,
  useCatalogRepositories,
} from '@/features/catalog';
import { type DashboardSnapshot, useFinanceRepositories } from '@/features/finance';
import { useInventoryRepository } from '@/features/inventory';
import { SyncStatusBanner } from '@/features/sync';
import { formatQuantity, type MilliQuantity } from '@/shared/domain/quantity';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';

const ORTAK_LOGO = require('../../../assets/images/ortak-logo.png') as number;
const ORTAK_MASCOT = require('../../../assets/images/ortak-mascot.png') as number;

interface StockAlertItem {
  readonly product: Product;
  readonly currentStockMilli: MilliQuantity;
  readonly isOutOfStock: boolean;
}

export default function DashboardScreen() {
  const router = useRouter();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const { financeRepository } = useFinanceRepositories();
  const { productRepo } = useCatalogRepositories();
  const inventoryRepo = useInventoryRepository();

  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [stockAlerts, setStockAlerts] = useState<StockAlertItem[]>([]);
  const [totalAlertCount, setTotalAlertCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      if (!activeOrganizationId) {
        return;
      }
      setSnapshot(financeRepository.getDashboardSnapshot(activeOrganizationId));

      const products = productRepo.list(activeOrganizationId, {
        includeArchived: false,
        limit: 500,
      });
      const balances = inventoryRepo.listBalancesForOrganization(activeOrganizationId);

      const alerts: StockAlertItem[] = [];
      for (const product of products) {
        const currentStockMilli = balances[product.id]?.currentStockMilli ?? 0;
        const isOutOfStock = currentStockMilli <= 0;
        const isCritical =
          !isOutOfStock && product.minStockMilli > 0 && currentStockMilli <= product.minStockMilli;
        if (isOutOfStock || isCritical) {
          alerts.push({ product, currentStockMilli, isOutOfStock });
        }
      }

      alerts.sort((a, b) => {
        if (a.isOutOfStock !== b.isOutOfStock) {
          return a.isOutOfStock ? -1 : 1;
        }
        return a.currentStockMilli - b.currentStockMilli;
      });

      setTotalAlertCount(alerts.length);
      setStockAlerts(alerts.slice(0, 4));
    }, [activeOrganizationId, financeRepository, inventoryRepo, productRepo]),
  );

  const grossProfitPrefix = snapshot && snapshot.todayGrossProfitMinor >= 0 ? '+' : '';

  return (
    <Screen>
      {/* 1. Top Header Bar */}
      <View className="mb-4 flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-2.5">
          <Image
            source={ORTAK_LOGO}
            accessibilityLabel="Ortak logosu"
            className="h-10 w-10 rounded-lg border border-border"
            resizeMode="cover"
          />
          <View>
            <Text variant="heading">Ortak</Text>
            <Text variant="caption" muted>
              Bugünün işletme özeti
            </Text>
          </View>
        </View>

        <View className="flex-row items-center gap-2">
          <SyncStatusBanner variant="pill" />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Ayarlar ve Diğer"
            onPress={() => router.push('/(tabs)/more')}
            className="h-9 w-9 items-center justify-center rounded-full border border-border bg-surface-raised active:opacity-80">
            <Settings size={18} color="#64748B" />
          </Pressable>
        </View>
      </View>

      {/* 2. Hero Revenue Card ("Bugün Ciro") */}
      <View className="mb-3 rounded-2xl border border-primary bg-primary p-5">
        <Text variant="caption" className="text-primary-contrast/80">
          Bugün Ciro
        </Text>
        <Text variant="display" mono className="mt-1 text-primary-contrast">
          {snapshot ? formatMinorMoneyTr(snapshot.todayRevenueMinor) : '—'}
        </Text>

        <View className="mt-4 flex-row flex-wrap items-center gap-2">
          <View className="rounded-full bg-white/15 px-3 py-1">
            <Text variant="caption" mono className="font-semibold text-[#34D399]">
              {`Brüt Kâr: ${
                snapshot
                  ? `${grossProfitPrefix}${formatMinorMoneyTr(snapshot.todayGrossProfitMinor)}`
                  : '—'
              }`}
            </Text>
          </View>
          <View className="rounded-full bg-white/15 px-3 py-1">
            <Text variant="caption" mono className="font-semibold text-primary-contrast">
              {snapshot ? `${snapshot.todaySaleCount} Satış` : '—'}
            </Text>
          </View>
        </View>
      </View>

      {/* 3. 2-Column Secondary KPI Row */}
      <View className="mb-3 flex-row gap-3">
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/finance')}
          className="flex-1 rounded-xl border border-border bg-surface-raised p-4 active:opacity-80">
          <View className="flex-row items-center gap-1.5">
            <Wallet size={16} color="#10B981" />
            <Text variant="caption" muted>
              Net Nakit Kasa
            </Text>
          </View>
          <Text variant="heading" mono className="mt-2">
            {snapshot ? formatMinorMoneyTr(snapshot.cashRegisterNetMinor) : '—'}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/(tabs)/products')}
          className="flex-1 rounded-xl border border-border bg-surface-raised p-4 active:opacity-80">
          <View className="flex-row items-center gap-1.5">
            <AlertTriangle size={16} color="#D97706" />
            <Text variant="caption" muted>
              Kritik Stok
            </Text>
          </View>
          <Text
            variant="heading"
            mono
            className={`mt-2 ${
              snapshot && snapshot.criticalStockCount > 0 ? 'text-warning' : ''
            }`}>
            {snapshot ? `${snapshot.criticalStockCount} ürün` : '—'}
          </Text>
          <Text variant="caption" muted className="mt-0.5">
            Asgari seviye altı
          </Text>
        </Pressable>
      </View>

      {/* 4. Compact Horizontal Balance Bar */}
      <View className="mb-4 flex-row items-center rounded-xl border border-border bg-surface-raised p-3.5">
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/customers')}
          className="flex-1 pr-3 active:opacity-80">
          <Text variant="caption" muted>
            Müşteri Alacakları
          </Text>
          <Text variant="label" mono className="mt-0.5 font-semibold text-primary">
            {snapshot ? formatMinorMoneyTr(snapshot.totalReceivablesMinor) : '—'}
          </Text>
        </Pressable>
        <View className="h-8 w-[1px] bg-border" />
        <View className="flex-1 pl-3">
          <Text variant="caption" muted>
            Stok Değeri
          </Text>
          <Text variant="label" mono className="mt-0.5 font-semibold">
            {snapshot ? formatMinorMoneyTr(snapshot.totalInventoryValuationMinor) : '—'}
          </Text>
        </View>
      </View>

      {/* 5. Biten ve Kritik Stoklar Card */}
      <View className="mb-4 rounded-xl border border-border bg-surface-raised p-4">
        <View className="mb-2.5 flex-row items-center justify-between">
          <Text variant="heading">Biten ve Kritik Stoklar</Text>
          {totalAlertCount > 4 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/(tabs)/products')}>
              <Text variant="caption" className="font-semibold text-primary">
                {`Tümünü Gör (${totalAlertCount})`}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {stockAlerts.length === 0 ? (
          <View className="rounded-lg bg-success/10 px-3 py-2.5">
            <Text variant="label" className="font-semibold text-success">
              Tüm stoklar yeterli seviyede
            </Text>
          </View>
        ) : (
          <View className="gap-2">
            {stockAlerts.map((item, idx) => (
              <View
                key={item.product.id}
                className={`flex-row items-center justify-between gap-2 ${
                  idx > 0 ? 'border-t border-border pt-2' : ''
                }`}>
                <View className="flex-1">
                  <Text variant="label" className="font-semibold" numberOfLines={1}>
                    {item.product.name}
                  </Text>
                  <View className="mt-1 flex-row items-center gap-2">
                    <Text variant="caption" mono muted>
                      {`${formatQuantity(item.currentStockMilli)} ${PRODUCT_UNIT_SHORT_TR[item.product.unit]}`}
                    </Text>
                    <View
                      className={`rounded-sm px-1.5 py-0.5 ${
                        item.isOutOfStock ? 'bg-danger/15' : 'bg-warning/15'
                      }`}>
                      <Text
                        variant="caption"
                        className={`font-semibold ${
                          item.isOutOfStock ? 'text-danger' : 'text-warning'
                        }`}>
                        {item.isOutOfStock ? 'Tükendi' : 'Kritik'}
                      </Text>
                    </View>
                  </View>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.product.name} için stok ekle`}
                  onPress={() =>
                    router.push({
                      pathname: '/inventory/movements',
                      params: { productId: item.product.id },
                    })
                  }
                  className="min-h-[36px] flex-row items-center rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1.5 active:opacity-80">
                  <Text variant="caption" className="font-semibold text-primary">
                    + Stok
                  </Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* 6. Ortak Asistan Highlight Card */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ortak Asistana soru sor"
        onPress={() => router.push('/ai')}
        className="mb-5 flex-row items-center gap-3 rounded-xl border border-border border-l-4 border-l-primary bg-surface-raised p-3.5 active:opacity-80">
        <Image
          source={ORTAK_MASCOT}
          accessibilityLabel="Ortak Asistan"
          className="h-12 w-12 rounded-full border border-border"
          resizeMode="cover"
        />
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text variant="label" className="font-semibold">
              Ortak Asistan
            </Text>
            <View className="rounded-sm bg-success/15 px-1.5 py-0.5">
              <Text variant="caption" className="font-semibold text-success">
                AI
              </Text>
            </View>
          </View>
          <Text variant="caption" muted className="mt-0.5">
            Bugün ne kadar kazandım?
          </Text>
        </View>
        <ChevronRight size={20} color="#64748B" />
      </Pressable>

      {/* 7. Hızlı İşlemler (4-Column Icon Grid) */}
      <Text variant="heading" className="mb-2.5">
        Hızlı İşlemler
      </Text>
      <View className="mb-4 flex-row gap-2">
        {[
          {
            label: 'Finans',
            route: '/finance' as const,
            icon: <Wallet size={20} color="#10B981" />,
          },
          {
            label: 'Veresiye',
            route: '/customers' as const,
            icon: <Users size={20} color="#1D4ED8" />,
          },
          {
            label: 'Stok Giriş',
            route: '/inventory/movements' as const,
            icon: <PackagePlus size={20} color="#D97706" />,
          },
          {
            label: 'Tedarikçi',
            route: '/suppliers' as const,
            icon: <Truck size={20} color="#1D4ED8" />,
          },
        ].map((action) => (
          <Pressable
            key={action.label}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => router.push(action.route)}
            className="flex-1 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-raised py-3.5 active:opacity-80">
            {action.icon}
            <Text variant="caption" className="font-semibold">
              {action.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
