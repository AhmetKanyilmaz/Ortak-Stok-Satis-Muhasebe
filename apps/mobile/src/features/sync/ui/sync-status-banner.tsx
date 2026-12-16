import { useRouter } from 'expo-router';
import { AlertTriangle, CheckCircle2, CloudOff, RefreshCw } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { Button } from '@/shared/ui/button';
import { Text } from '@/shared/ui/text';

import { useSyncStatus } from './sync-provider';

export interface SyncStatusBannerProps {
  readonly variant?: 'card' | 'pill';
}

export function SyncStatusBanner({ variant = 'card' }: SyncStatusBannerProps = {}) {
  const router = useRouter();
  const { bannerState, isSyncing, pendingTotal, counts, syncNow } = useSyncStatus();

  const statusMeta = (() => {
    switch (bannerState) {
        case 'synced':
          return {
            title: 'Senkronize',
            pillLabel: 'Senkronize',
            dotClass: 'bg-success',
            borderClass: 'border-success',
            textClass: 'text-success',
            icon: <CheckCircle2 size={18} color="#10B981" />,
          };
        case 'syncing':
          return {
            title: 'Senkronize ediliyor...',
            pillLabel: 'Eşitleniyor',
            dotClass: 'bg-primary',
            borderClass: 'border-info',
            textClass: 'text-info',
            icon: <RefreshCw size={18} color="#1D4ED8" />,
          };
        case 'pending_offline':
          return {
            title: 'Çevrimdışı / Beklemede',
            pillLabel: `Bekleyen: ${pendingTotal}`,
            dotClass: 'bg-warning',
            borderClass: 'border-warning',
            textClass: 'text-warning',
            icon: <CloudOff size={18} color="#D97706" />,
          };
        case 'conflict_or_error':
          return {
            title: 'Dikkat: Çakışma / Hata',
            pillLabel: 'Hata',
            dotClass: 'bg-danger',
            borderClass: 'border-danger',
            textClass: 'text-danger',
            icon: <AlertTriangle size={18} color="#DC2626" />,
          };
    }
  })();

  if (variant === 'pill') {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Senkronizasyon durumu: ${statusMeta.pillLabel}`}
        onPress={() => {
          if (bannerState === 'conflict_or_error') {
            router.push('/sync');
          } else {
            void syncNow();
          }
        }}
        className="flex-row items-center gap-1.5 rounded-full border border-border bg-surface-raised px-3 py-1.5 active:opacity-80">
        <View className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
        <Text variant="caption" className="font-semibold">
          {statusMeta.pillLabel}
        </Text>
      </Pressable>
    );
  }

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
