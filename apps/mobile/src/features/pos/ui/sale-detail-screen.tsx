import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { useAuthSession } from '@/features/auth';
import { formatMinorMoneyTr } from '@/features/catalog';
import {
  PAYMENT_METHOD_LABELS_TR,
  SALE_STATUS_LABELS_TR,
  type SaleDetail,
} from '@/features/pos/domain/entities';
import { formatQuantity, subtractQuantity } from '@/shared/domain/quantity';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';

import { usePosRepository } from './pos-provider';

export function SaleDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ saleId: string }>();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const user = useAuthSession((s) => s.user);
  const posRepo = usePosRepository();

  const [detail, setDetail] = useState<SaleDetail | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isReturning, setIsReturning] = useState(false);

  const refresh = useCallback(() => {
    if (!activeOrganizationId || !params.saleId) {
      return;
    }
    setDetail(posRepo.getSaleDetail(activeOrganizationId, params.saleId));
  }, [activeOrganizationId, params.saleId, posRepo]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const handleReturnItem = (saleItemId: string, remainingQtyMilli: number) => {
    if (!activeOrganizationId || !detail || remainingQtyMilli <= 0) {
      return;
    }
    setIsReturning(true);
    setErrorMessage(null);
    try {
      const updated = posRepo.returnSaleItems({
        organizationId: activeOrganizationId,
        saleId: detail.sale.id,
        lines: [{ saleItemId, returnQuantityMilli: remainingQtyMilli }],
        reason: 'Müşteri iadesi',
        createdBy: user?.id ?? null,
      });
      setDetail(updated);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'İade işlemi başarısız.');
    } finally {
      setIsReturning(false);
    }
  };

  if (!detail) {
    return (
      <Screen title="Satış Detayı">
        <Text variant="body" muted>
          Satış kaydı bulunamadı.
        </Text>
        <View className="mt-4">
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

  return (
    <Screen
      title={detail.sale.saleNumber}
      subtitle={`${SALE_STATUS_LABELS_TR[detail.sale.status]} · ${PAYMENT_METHOD_LABELS_TR[detail.sale.paymentMethod]}`}>
      {errorMessage ? (
        <View
          accessibilityRole="alert"
          className="mb-4 rounded-md border border-danger bg-surface-raised p-3">
          <Text variant="label" className="text-danger">
            {errorMessage}
          </Text>
        </View>
      ) : null}

      <View className="mb-4 rounded-md border border-border bg-surface-raised p-4">
        <View className="flex-row justify-between">
          <Text variant="body" muted>
            Ara Toplam
          </Text>
          <Text variant="body">{formatMinorMoneyTr(detail.sale.subtotalMinor)}</Text>
        </View>
        {detail.sale.discountMinor > 0 ? (
          <View className="mt-1 flex-row justify-between">
            <Text variant="body" muted>
              İndirim
            </Text>
            <Text variant="body">{`-${formatMinorMoneyTr(detail.sale.discountMinor)}`}</Text>
          </View>
        ) : null}
        <View className="mt-2 flex-row justify-between border-t border-border pt-2">
          <Text variant="heading">Toplam</Text>
          <Text variant="heading" className="text-primary">
            {formatMinorMoneyTr(detail.sale.totalMinor)}
          </Text>
        </View>
        {detail.sale.changeMinor > 0 ? (
          <View className="mt-1 flex-row justify-between">
            <Text variant="caption" muted>
              Para Üstü
            </Text>
            <Text variant="caption" muted>
              {formatMinorMoneyTr(detail.sale.changeMinor)}
            </Text>
          </View>
        ) : null}
      </View>

      <Text variant="heading" className="mb-2">
        Satış Kalemleri
      </Text>
      <View className="mb-6 gap-3">
        {detail.items.map((item) => {
          const remainingMilli = subtractQuantity(item.quantityMilli, item.returnedQuantityMilli);
          return (
            <View
              key={item.id}
              className="rounded-md border border-border bg-surface-raised p-4">
              <View className="flex-row items-start justify-between">
                <View className="flex-1">
                  <Text variant="label" className="font-semibold">
                    {item.productNameSnapshot}
                  </Text>
                  <Text variant="caption" muted className="mt-1">
                    {`Miktar: ${formatQuantity(item.quantityMilli)} · Birim: ${formatMinorMoneyTr(item.unitPriceMinor)}`}
                  </Text>
                  {item.returnedQuantityMilli > 0 ? (
                    <Text variant="caption" className="mt-1 text-warning">
                      {`İade Edilen: ${formatQuantity(item.returnedQuantityMilli)}`}
                    </Text>
                  ) : null}
                </View>
                <Text variant="label" className="font-semibold">
                  {formatMinorMoneyTr(item.lineTotalMinor)}
                </Text>
              </View>

              {remainingMilli > 0 ? (
                <View className="mt-3">
                  <Button
                    label="İade Al"
                    variant="danger"
                    loading={isReturning}
                    onPress={() => {
                      handleReturnItem(item.id, remainingMilli);
                    }}
                  />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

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
