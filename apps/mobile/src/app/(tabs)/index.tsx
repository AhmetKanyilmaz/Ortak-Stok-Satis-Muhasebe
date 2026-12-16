import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { useAuthSession } from '@/features/auth';
import { formatMinorMoneyTr } from '@/features/catalog';
import { type DashboardSnapshot, useFinanceRepositories } from '@/features/finance';
import { SyncStatusBanner } from '@/features/sync';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { StatTile } from '@/shared/ui/stat-tile';
import { Text } from '@/shared/ui/text';

export default function DashboardScreen() {
  const router = useRouter();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const { financeRepository } = useFinanceRepositories();
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!activeOrganizationId) {
        return;
      }
      setSnapshot(financeRepository.getDashboardSnapshot(activeOrganizationId));
    }, [activeOrganizationId, financeRepository]),
  );

  return (
    <Screen title="Ortak" subtitle="Bugünün işletme özeti">
      <SyncStatusBanner />
      <View className="flex-row gap-3">
        <StatTile
          label="Bugün ciro"
          value={snapshot ? formatMinorMoneyTr(snapshot.todayRevenueMinor) : '—'}
          hint="Net günlük satış"
        />
        <StatTile
          label="Brüt kâr"
          value={snapshot ? formatMinorMoneyTr(snapshot.todayGrossProfitMinor) : '—'}
          hint="Satış maliyeti düşülmüş"
        />
      </View>
      <View className="mt-3 flex-row gap-3">
        <StatTile
          label="Satış adedi"
          value={snapshot ? String(snapshot.todaySaleCount) : '—'}
          hint="Bugünkü fiş sayısı"
        />
        <StatTile
          label="Kritik stok"
          value={snapshot ? `${snapshot.criticalStockCount} ürün` : '—'}
          hint="Asgari seviye altı"
        />
      </View>

      <View className="mt-4 rounded-md border border-border bg-surface-raised p-4">
        <View className="flex-row items-center justify-between">
          <Text variant="caption" muted>
            Net Nakit Kasa
          </Text>
          <Text variant="label" mono className="font-semibold">
            {snapshot ? formatMinorMoneyTr(snapshot.cashRegisterNetMinor) : '—'}
          </Text>
        </View>
        <View className="mt-2 flex-row items-center justify-between">
          <Text variant="caption" muted>
            Müşteri Alacakları
          </Text>
          <Text variant="label" mono className="font-semibold text-primary">
            {snapshot ? formatMinorMoneyTr(snapshot.totalReceivablesMinor) : '—'}
          </Text>
        </View>
        <View className="mt-2 flex-row items-center justify-between">
          <Text variant="caption" muted>
            Toplam Stok Değeri
          </Text>
          <Text variant="label" mono className="font-semibold">
            {snapshot ? formatMinorMoneyTr(snapshot.totalInventoryValuationMinor) : '—'}
          </Text>
        </View>
      </View>

      <Text variant="heading" className="mb-2 mt-6">
        Hızlı işlemler
      </Text>
      <View className="gap-2">
        <View className="flex-row gap-2">
          <View className="flex-1">
            <Button
              label="Finans ve Kasa"
              variant="secondary"
              onPress={() => router.push('/finance')}
            />
          </View>
          <View className="flex-1">
            <Button
              label="Müşteriler (Veresiye)"
              variant="secondary"
              onPress={() => router.push('/customers')}
            />
          </View>
        </View>
        <Button
          label="Detaylı Raporlar"
          variant="primary"
          onPress={() => router.push('/(tabs)/reports')}
        />
        <Button
          label="Ortak Asistana Sor"
          variant="secondary"
          onPress={() => router.push('/ai')}
        />
      </View>
    </Screen>
  );
}
