import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { useAuthSession } from '@/features/auth';
import { formatMinorMoneyTr } from '@/features/catalog';
import {
  PAYMENT_METHOD_LABELS_TR,
  SALE_STATUS_LABELS_TR,
  type SaleSummary,
} from '@/features/pos/domain/entities';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';

import { usePosRepository } from './pos-provider';

export function SalesHistoryScreen() {
  const router = useRouter();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const posRepo = usePosRepository();
  const [sales, setSales] = useState<SaleSummary[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!activeOrganizationId) {
        setSales([]);
        return;
      }
      setSales(posRepo.listSales(activeOrganizationId, 100));
    }, [activeOrganizationId, posRepo]),
  );

  return (
    <Screen title="Satış Geçmişi" subtitle="Tamamlanan ve iade edilen işlemler" scroll={false}>
      {sales.length === 0 ? (
        <View className="flex-1 justify-center">
          <EmptyState
            title="Henüz satış kaydı yok"
            description="Hızlı Satış sekmesinden ilk satışınızı tamamladığınızda burada listelenir."
          />
        </View>
      ) : (
        <ScrollView className="flex-1" contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
          {sales.map((sale) => (
            <Pressable
              key={sale.id}
              accessibilityRole="button"
              onPress={() => {
                router.push({
                  pathname: '/sales/[saleId]',
                  params: { saleId: sale.id },
                });
              }}
              className="min-h-[64px] rounded-md border border-border bg-surface-raised p-4 active:opacity-80">
              <View className="flex-row items-center justify-between">
                <View className="flex-1">
                  <Text variant="heading">{sale.saleNumber}</Text>
                  <Text variant="caption" muted className="mt-1">
                    {`${PAYMENT_METHOD_LABELS_TR[sale.paymentMethod]} · ${SALE_STATUS_LABELS_TR[sale.status]}`}
                  </Text>
                </View>
                <Text variant="heading" className="text-primary">
                  {formatMinorMoneyTr(sale.totalMinor)}
                </Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      )}

      <View className="py-3">
        <Button
          label="Geri Dön"
          variant="ghost"
          onPress={() => {
            router.back();
          }}
        />
      </View>
    </Screen>
  );
}
