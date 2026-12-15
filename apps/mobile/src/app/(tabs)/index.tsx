import { View } from 'react-native';

import { SyncStatusBanner } from '@/features/sync';
import { Screen } from '@/shared/ui/screen';
import { StatTile } from '@/shared/ui/stat-tile';
import { Text } from '@/shared/ui/text';

/**
 * Dashboard. Real figures arrive in FT-07; this shell shows the required layout
 * and the empty state so the screen is complete, not blank.
 */
export default function DashboardScreen() {
  return (
    <Screen title="Panel" subtitle="Bugünün özeti">
      <SyncStatusBanner />
      <View className="flex-row gap-3">
        <StatTile label="Bugün ciro" value="—" hint="FT-07" />
        <StatTile label="Brüt kâr" value="—" hint="FT-07" />
      </View>
      <View className="mt-3 flex-row gap-3">
        <StatTile label="Satış adedi" value="—" hint="FT-07" />
        <StatTile label="Kritik stok" value="—" hint="FT-07" />
      </View>

      <Text variant="heading" className="mb-2 mt-6">
        Hızlı işlemler
      </Text>
      <View className="rounded-md border border-border bg-surface-raised p-4">
        <Text variant="body" muted>
          {'Satış, ürün ve stok işlemleri alt menüden yapılır. Özet veriler FT-07 raporlama checkpoint\'inde bağlanacak.'}
        </Text>
      </View>
    </Screen>
  );
}
