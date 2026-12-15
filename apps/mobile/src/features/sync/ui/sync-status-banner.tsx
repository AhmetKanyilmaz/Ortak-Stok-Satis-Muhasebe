import { useRouter } from 'expo-router';
import { AlertTriangle, CheckCircle2, CloudOff, RefreshCw } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { Button } from '@/shared/ui/button';
import { Text } from '@/shared/ui/text';

import { useSyncStatus } from './sync-provider';

export function SyncStatusBanner() {
  const router = useRouter();
  const { bannerState, isSyncing, pendingTotal, counts, syncNow } = useSyncStatus();

  const statusMeta = (() => {
    switch (bannerState) {
      case 'synced':
        return {
          title: 'Senkronize',
          borderClass: 'border-success',
          textClass: 'text-success',
          icon: <CheckCircle2 size={18} color="#16A34A" />,
        };
      case 'syncing':
        return {
          title: 'Senkronize ediliyor...',
          borderClass: 'border-info',
          textClass: 'text-info',
          icon: <RefreshCw size={18} color="#146CDC" />,
        };
      case 'pending_offline':
        return {
          title: 'Çevrimdışı / Beklemede',
          borderClass: 'border-warning',
          textClass: 'text-warning',
          icon: <CloudOff size={18} color="#D97706" />,
        };
      case 'conflict_or_error':
        return {
          title: 'Dikkat: Çakışma / Hata',
          borderClass: 'border-danger',
          textClass: 'text-danger',
          icon: <AlertTriangle size={18} color="#DC2626" />,
        };
    }
  })();

  return (
    <View className={`mb-4 rounded-md border bg-surface-raised p-3 ${statusMeta.borderClass}`}>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          router.push('/sync');
        }}
        className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2">
          {statusMeta.icon}
          <View>
            <Text variant="label" className={`font-semibold ${statusMeta.textClass}`}>
              {statusMeta.title}
            </Text>
            <Text variant="caption" muted>
              {`Bekleyen işlem: ${pendingTotal}${
                counts.dead_letter > 0 ? ` · Çakışma: ${counts.dead_letter}` : ''
              }`}
            </Text>
          </View>
        </View>
        <Text variant="caption" className="font-semibold text-primary">
          Kuyruk ›
        </Text>
      </Pressable>

      <View className="mt-3">
        <Button
          label="Şimdi Senkronize Et"
          variant="secondary"
          loading={isSyncing}
          onPress={() => {
            void syncNow();
          }}
        />
      </View>
    </View>
  );
}
