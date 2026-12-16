import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { useAuthSession } from '@/features/auth';
import { formatMinorMoneyTr } from '@/features/catalog';
import {
  REPORT_PERIOD_LABELS_TR,
  type ReportPeriod,
  type ReportsSnapshot,
} from '@/features/finance/domain/entities';
import { useFinanceRepositories } from '@/features/finance/ui/finance-provider';
import { divRoundHalfUp, type MinorUnits } from '@/shared/domain/money';
import { formatQuantity } from '@/shared/domain/quantity';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { Screen } from '@/shared/ui/screen';
import { StatTile } from '@/shared/ui/stat-tile';
import { Text } from '@/shared/ui/text';

function computeSharePercent(partMinor: MinorUnits, totalMinor: MinorUnits): number {
  if (partMinor <= 0 || totalMinor <= 0) {
    return 0;
  }
  const pct = Number(divRoundHalfUp(BigInt(partMinor) * 100n, BigInt(totalMinor)));
  return Math.max(0, Math.min(100, pct));
}

export function ReportsScreen() {
  const router = useRouter();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const { financeRepository } = useFinanceRepositories();

  const [period, setPeriod] = useState<ReportPeriod>('daily');
  const [snapshot, setSnapshot] = useState<ReportsSnapshot | null>(null);

  const loadSnapshot = useCallback(() => {
    if (!activeOrganizationId) {
      return;
    }
    setSnapshot(financeRepository.getReportsSnapshot(activeOrganizationId, period));
  }, [activeOrganizationId, financeRepository, period]);

  useFocusEffect(
    useCallback(() => {
      loadSnapshot();
    }, [loadSnapshot]),
  );

  if (!activeOrganizationId || !snapshot) {
    return (
      <Screen>
        <EmptyState
          title="Rapor verisi yok"
          description="Raporları görüntülemek için aktif bir işletme seçin."
        />
      </Screen>
    );
  }

  const { metrics, paymentBreakdown } = snapshot;
  const cashPct = computeSharePercent(paymentBreakdown.cashMinor, paymentBreakdown.totalMinor);
  const cardPct = computeSharePercent(paymentBreakdown.cardMinor, paymentBreakdown.totalMinor);
  const creditPct = computeSharePercent(paymentBreakdown.creditMinor, paymentBreakdown.totalMinor);

  return (
    <Screen>
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, gap: 16 }}>
        <View>
          <Text variant="display">Raporlar ve Finans</Text>
          <Text variant="caption" className="mt-0.5 text-content-muted">
            Satış kârlılığı, kasa, stok değeri ve cari özetler
          </Text>
        </View>

        <View className="flex-row gap-2">
          {(['daily', 'weekly', 'monthly'] as const).map((p) => {
            const active = period === p;
            return (
              <Pressable
                key={p}
                onPress={() => setPeriod(p)}
                className={`flex-1 items-center rounded-lg border py-2.5 ${
                  active ? 'border-primary bg-primary/10' : 'border-border bg-surface-raised'
                }`}
              >
                <Text
                  variant="body"
                  className={active ? 'font-semibold text-primary' : 'text-content-muted'}
                >
                  {REPORT_PERIOD_LABELS_TR[p]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View className="flex-row flex-wrap gap-3">
          <View className="min-w-[46%] flex-1">
            <StatTile
              label="Net Satış Cirosu"
              value={formatMinorMoneyTr(metrics.netRevenueMinor)}
              hint={`${metrics.saleCount} satış`}
            />
          </View>
          <View className="min-w-[46%] flex-1">
            <StatTile
              label="Brüt Kâr"
              value={formatMinorMoneyTr(metrics.grossProfitMinor)}
              hint={`Maliyet: ${formatMinorMoneyTr(metrics.cogsMinor)}`}
            />
          </View>
          <View className="min-w-[46%] flex-1">
            <StatTile
              label="İşletme Gideri"
              value={formatMinorMoneyTr(metrics.operatingExpenseMinor)}
              hint={`Ek Gelir: ${formatMinorMoneyTr(metrics.otherIncomeMinor)}`}
            />
          </View>
          <View className="min-w-[46%] flex-1">
            <StatTile
              label="Gider Sonrası Net"
              value={formatMinorMoneyTr(metrics.netOperatingResultMinor)}
              hint={metrics.netOperatingResultMinor >= 0 ? 'Kârda' : 'Ekside'}
            />
          </View>
        </View>

        <View className="gap-3 rounded-xl border border-border bg-surface-raised p-4">
          <Text variant="heading">Ödeme Yöntemi Dağılımı</Text>
          {[
            { label: 'Nakit', amount: paymentBreakdown.cashMinor, pct: cashPct, bar: 'bg-success' },
            { label: 'Kart', amount: paymentBreakdown.cardMinor, pct: cardPct, bar: 'bg-primary' },
            {
              label: 'Veresiye',
              amount: paymentBreakdown.creditMinor,
              pct: creditPct,
              bar: 'bg-warning',
            },
          ].map((row) => (
            <View key={row.label} className="gap-1">
              <View className="flex-row items-center justify-between">
                <Text variant="caption" className="text-content-muted">
                  {row.label} (%{row.pct})
                </Text>
                <Text variant="caption" mono className="font-semibold">
                  {formatMinorMoneyTr(row.amount)}
                </Text>
              </View>
              <View className="h-2.5 w-full overflow-hidden rounded-full bg-surface">
                <View className={`h-full rounded-full ${row.bar}`} style={{ width: `${row.pct}%` }} />
              </View>
            </View>
          ))}
        </View>

        <View className="gap-2.5 rounded-xl border border-border bg-surface-raised p-4">
          <Text variant="heading">En Çok Satan Ürünler</Text>
          {snapshot.topProducts.length === 0 ? (
            <Text variant="caption" className="text-content-muted">
              Bu dönemde henüz satış kaydı yok.
            </Text>
          ) : (
            snapshot.topProducts.map((item, idx) => (
              <View
                key={item.productId}
                className="flex-row items-center justify-between border-b border-border pb-2 last:border-b-0 last:pb-0"
              >
                <View className="flex-1 pr-3">
                  <Text variant="body" className="font-semibold">
                    {idx + 1}. {item.productName}
                  </Text>
                  <Text variant="caption" className="text-content-muted">
                    Miktar: {formatQuantity(item.netQuantityMilli)} • Kâr:{' '}
                    {formatMinorMoneyTr(item.grossProfitMinor)}
                  </Text>
                </View>
                <Text variant="body" mono className="font-semibold">
                  {formatMinorMoneyTr(item.netRevenueMinor)}
                </Text>
              </View>
            ))
          )}
        </View>

        <View className="gap-2.5 rounded-xl border border-border bg-surface-raised p-4">
          <Text variant="heading">Bilanço ve Risk Özeti</Text>
          <View className="flex-row items-center justify-between">
            <Text variant="body" className="text-content-muted">
              Toplam Stok Değeri
            </Text>
            <Text variant="body" className="font-semibold">
              {formatMinorMoneyTr(snapshot.totalInventoryValuationMinor)}
            </Text>
          </View>
          <View className="flex-row items-center justify-between">
            <Text variant="body" className="text-content-muted">
              Kritik Stoktaki Ürünler
            </Text>
            <Text
              variant="body"
              className={`font-semibold ${
                snapshot.criticalStockCount > 0 ? 'text-warning' : 'text-success'
              }`}
            >
              {snapshot.criticalStockCount} ürün
            </Text>
          </View>
          <View className="flex-row items-center justify-between">
            <Text variant="body" className="text-content-muted">
              Müşteri Alacakları (Veresiye)
            </Text>
            <Text variant="body" className="font-semibold text-primary">
              {formatMinorMoneyTr(snapshot.totalReceivablesMinor)}
            </Text>
          </View>
          <View className="flex-row items-center justify-between">
            <Text variant="body" className="text-content-muted">
              Tedarikçi Borç Bakiyesi
            </Text>
            <Text variant="body" className="font-semibold text-danger">
              {formatMinorMoneyTr(snapshot.totalSupplierDebtMinor)}
            </Text>
          </View>
          <View className="flex-row items-center justify-between border-t border-border pt-2">
            <Text variant="body" className="text-content-muted">
              Net Nakit Kasa
            </Text>
            <Text variant="body" className="font-semibold">
              {formatMinorMoneyTr(snapshot.cashRegister.netCashBalanceMinor)}
            </Text>
          </View>
        </View>

        <View className="gap-2.5 rounded-xl border border-border bg-surface-raised p-4">
          <Text variant="heading">KDV Özeti (Tahmini)</Text>
          <View className="flex-row items-center justify-between">
            <Text variant="body" className="text-content-muted">
              Hesaplanan KDV (Satışlar)
            </Text>
            <Text variant="body" mono className="font-semibold">
              {formatMinorMoneyTr(snapshot.vatSummary.outputVatMinor)}
            </Text>
          </View>
          <View className="flex-row items-center justify-between">
            <Text variant="body" className="text-content-muted">
              İndirilecek KDV (Alışlar)
            </Text>
            <Text variant="body" mono className="font-semibold text-primary">
              {formatMinorMoneyTr(snapshot.vatSummary.inputVatMinor)}
            </Text>
          </View>
          <View className="flex-row items-center justify-between border-t border-border pt-2">
            <Text variant="body" className="font-semibold">
              {snapshot.vatSummary.netVatMinor >= 0
                ? 'Tahmini Ödenecek KDV'
                : 'Tahmini Devreden KDV'}
            </Text>
            <Text
              variant="body"
              mono
              className={`font-semibold ${
                snapshot.vatSummary.netVatMinor >= 0 ? 'text-warning' : 'text-success'
              }`}
            >
              {formatMinorMoneyTr(Math.abs(snapshot.vatSummary.netVatMinor))}
            </Text>
          </View>
          {snapshot.vatSummary.breakdown.length > 0 ? (
            <View className="gap-1 border-t border-border pt-2">
              {snapshot.vatSummary.breakdown.map((row) => (
                <View key={row.vatRatePercent} className="flex-row items-center justify-between">
                  <Text variant="caption" className="text-content-muted">
                    {`%${row.vatRatePercent} KDV`}
                  </Text>
                  <Text variant="caption" className="text-content-muted">
                    {`Satış: ${formatMinorMoneyTr(row.outputVatMinor)} · Alış: ${formatMinorMoneyTr(row.inputVatMinor)}`}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          <Text variant="caption" className="mt-1 text-content-muted">
            Bilgilendirme amaçlı iç yüzde tahmini hesabıdır; resmi KDV beyannamesi yerine geçmez.
            Kesin tutarlar için mali müşavirinize danışın.
          </Text>
        </View>

        <View className="flex-row gap-2">
          <View className="flex-1">
            <Button
              label="Kasa / Giderler"
              variant="secondary"
              onPress={() => router.push('/finance')}
            />
          </View>
          <View className="flex-1">
            <Button
              label="Müşteriler"
              variant="secondary"
              onPress={() => router.push('/customers')}
            />
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}
