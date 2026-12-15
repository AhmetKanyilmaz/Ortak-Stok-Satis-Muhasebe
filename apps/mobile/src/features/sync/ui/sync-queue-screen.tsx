import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { type SyncOutboxRecord } from '@/features/sync/domain/outbox';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';

import { useSyncStatus } from './sync-provider';

const STATUS_LABELS_TR: Record<SyncOutboxRecord['status'], string> = {
  pending: 'Beklemede',
  processing: 'Gönderiliyor',
  synced: 'Senkronize',
  failed: 'Yeniden Denenecek',
  dead_letter: 'Çakışma / Müdahale Gerekli',
};

export function SyncQueueScreen() {
  const router = useRouter();
  const { counts, isSyncing, pendingTotal, syncNow, refreshCounts, retryOutboxRow, listUnresolved } =
    useSyncStatus();
  const [rows, setRows] = useState<SyncOutboxRecord[]>([]);

  const reload = useCallback(() => {
    refreshCounts();
    setRows(listUnresolved());
  }, [listUnresolved, refreshCounts]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  const handleSyncNow = async () => {
    await syncNow();
    reload();
  };

  return (
    <Screen title="Senkronizasyon Kuyruğu" subtitle="Çevrimdışı işlem durumu ve çakışma çözümü">
      <View className="mb-4 rounded-md border border-border bg-surface-raised p-4">
        <View className="flex-row justify-between">
          <Text variant="body" muted>
            Bekleyen Toplam
          </Text>
          <Text variant="heading" className="text-primary">
            {String(pendingTotal)}
          </Text>
        </View>
        <View className="mt-1 flex-row justify-between">
          <Text variant="caption" muted>
            Başarısız / Yeniden Denenecek
          </Text>
          <Text variant="caption">{String(counts.failed)}</Text>
        </View>
        <View className="mt-1 flex-row justify-between">
          <Text variant="caption" muted>
            Çakışma / Hata (dead_letter)
          </Text>
          <Text variant="caption" className={counts.dead_letter > 0 ? 'font-semibold text-danger' : ''}>
            {String(counts.dead_letter)}
          </Text>
        </View>

        <View className="mt-4">
          <Button
            label="Şimdi Senkronize Et"
            variant="primary"
            loading={isSyncing}
            onPress={() => {
              void handleSyncNow();
            }}
          />
        </View>
      </View>

      {rows.length === 0 ? (
        <View className="mb-6">
          <EmptyState
            title="Tüm işlemler senkronize"
            description="Bekleyen veya hata almış yerel işlem bulunmuyor."
          />
        </View>
      ) : (
        <View className="mb-6 gap-3">
          {rows.map((row) => (
            <View
              key={row.id}
              className="rounded-md border border-border bg-surface-raised p-4">
              <View className="flex-row items-center justify-between">
                <Text variant="label" className="font-semibold">
                  {row.operationType}
                </Text>
                <Text
                  variant="caption"
                  className={
                    row.status === 'dead_letter'
                      ? 'font-semibold text-danger'
                      : row.status === 'failed'
                        ? 'font-semibold text-warning'
                        : 'text-content-muted'
                  }>
                  {STATUS_LABELS_TR[row.status]}
                </Text>
              </View>
              <Text variant="caption" muted className="mt-1">
                {`Varlık: ${row.aggregateType} · Deneme: ${row.retryCount}`}
              </Text>
              {row.lastError ? (
                <Text variant="caption" className="mt-2 text-danger">
                  {row.lastError}
                </Text>
              ) : null}

              {row.status === 'failed' || row.status === 'dead_letter' ? (
                <View className="mt-3">
                  <Button
                    label="Tekrar Dene"
                    variant="secondary"
                    onPress={() => {
                      retryOutboxRow(row.id);
                      void handleSyncNow();
                    }}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      )}

      <Button
        label="Geri Dön"
        variant="ghost"
        onPress={() => {
          router.back();
        }}
      />
    </Screen>
  );
}
