import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { useAuthSession } from '@/features/auth';
import {
  formatMinorMoneyInput,
  formatMinorMoneyTr,
  parseMajorMoneyInput,
  useCatalogRepositories,
} from '@/features/catalog';
import {
  PURCHASE_ORDER_STATUS_LABELS_TR,
  type PurchaseOrderDetail,
} from '@/features/suppliers/domain/entities';
import { formatQuantity, parseQuantity, subtractQuantity } from '@/shared/domain/quantity';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

import { useSupplierRepositories } from './supplier-provider';

export function PurchaseOrderDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ orderId: string }>();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const user = useAuthSession((s) => s.user);
  const { supplierRepo, purchaseOrderRepo } = useSupplierRepositories();
  const { productRepo } = useCatalogRepositories();

  const [detail, setDetail] = useState<PurchaseOrderDetail | null>(null);
  const [supplierName, setSupplierName] = useState('');
  const [productNames, setProductNames] = useState<Record<string, string>>({});
  const [qtyInputs, setQtyInputs] = useState<Record<string, string>>({});
  const [costInputs, setCostInputs] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const refresh = useCallback(() => {
    if (!activeOrganizationId || !params.orderId) {
      return;
    }
    const found = purchaseOrderRepo.getPurchaseOrderDetail(activeOrganizationId, params.orderId);
    setDetail(found);
    if (found) {
      const sup = supplierRepo.findSupplierById(activeOrganizationId, found.order.supplierId);
      setSupplierName(sup?.name ?? 'Tedarikçi');

      const nextQty: Record<string, string> = {};
      const nextCost: Record<string, string> = {};
      for (const item of found.items) {
        const remaining = Math.max(
          0,
          subtractQuantity(item.orderedQuantityMilli, item.receivedQuantityMilli),
        );
        nextQty[item.id] = formatQuantity(remaining);
        nextCost[item.id] = formatMinorMoneyInput(item.unitCostMinor);
      }
      setQtyInputs(nextQty);
      setCostInputs(nextCost);
    }

    const pMap: Record<string, string> = {};
    for (const prod of productRepo.list(activeOrganizationId, { includeArchived: true })) {
      pMap[prod.id] = prod.name;
    }
    setProductNames(pMap);
  }, [activeOrganizationId, params.orderId, productRepo, purchaseOrderRepo, supplierRepo]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const handleConfirmReceipt = () => {
    if (!activeOrganizationId || !detail) {
      return;
    }
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const lines = detail.items
        .map((item) => {
          const rawQty = qtyInputs[item.id]?.trim() ?? '0';
          const receivedQuantityMilli = parseQuantity(rawQty);
          if (receivedQuantityMilli <= 0) {
            return null;
          }
          const rawCost = costInputs[item.id]?.trim() ?? '0';
          const unitCostMinor = parseMajorMoneyInput(rawCost);
          return {
            purchaseOrderItemId: item.id,
            receivedQuantityMilli,
            unitCostMinor,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (lines.length === 0) {
        setErrorMessage('Teslim alınacak en az bir kalem için miktar girin.');
        return;
      }

      purchaseOrderRepo.receivePurchaseOrderItems({
        organizationId: activeOrganizationId,
        purchaseOrderId: detail.order.id,
        lines,
        createdBy: user?.id ?? null,
      });
      setSuccessMessage('Mal kabulü tamamlandı; stoklar ve tedarikçi borcu güncellendi.');
      refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Mal kabulü başarısız.');
    }
  };

  if (!detail) {
    return (
      <Screen title="Sipariş Detayı">
        <Text variant="body" muted>
          Sipariş bulunamadı.
        </Text>
      </Screen>
    );
  }

  const canReceive =
    detail.order.status === 'ordered' || detail.order.status === 'partially_received';

  return (
    <Screen
      title={detail.order.orderNumber}
      subtitle={`${supplierName} · ${PURCHASE_ORDER_STATUS_LABELS_TR[detail.order.status]}`}>
      {errorMessage ? (
        <View
          accessibilityRole="alert"
          className="mb-4 rounded-md border border-danger bg-surface-raised p-3">
          <Text variant="label" className="text-danger">
            {errorMessage}
          </Text>
        </View>
      ) : null}

      {successMessage ? (
        <View className="mb-4 rounded-md border border-success bg-surface-raised p-3">
          <Text variant="label" className="text-success">
            {successMessage}
          </Text>
        </View>
      ) : null}

      <View className="mb-4 rounded-md border border-border bg-surface-raised p-4">
        <View className="flex-row justify-between">
          <Text variant="body" muted>
            Sipariş Toplamı
          </Text>
          <Text variant="heading" className="text-primary">
            {formatMinorMoneyTr(detail.order.totalMinor)}
          </Text>
        </View>
      </View>

      <Text variant="heading" className="mb-2">
        Sipariş Kalemleri ve Mal Kabul
      </Text>
      <View className="mb-6 gap-3">
        {detail.items.map((item) => (
          <View
            key={item.id}
            className="rounded-md border border-border bg-surface-raised p-4">
            <Text variant="label" className="font-semibold">
              {productNames[item.productId] ?? item.productId}
            </Text>
            <Text variant="caption" muted className="mb-3 mt-1">
              {`Sipariş: ${formatQuantity(item.orderedQuantityMilli)} · Teslim Alınan: ${formatQuantity(item.receivedQuantityMilli)}`}
            </Text>

            {canReceive ? (
              <View className="flex-row gap-3">
                <View className="flex-1">
                  <TextField
                    label="Teslim Alınacak Miktar"
                    keyboardType="decimal-pad"
                    value={qtyInputs[item.id] ?? ''}
                    onChangeText={(val) => {
                      setQtyInputs((prev) => ({ ...prev, [item.id]: val }));
                    }}
                  />
                </View>
                <View className="flex-1">
                  <TextField
                    label="Birim Maliyet (₺)"
                    keyboardType="decimal-pad"
                    value={costInputs[item.id] ?? ''}
                    onChangeText={(val) => {
                      setCostInputs((prev) => ({ ...prev, [item.id]: val }));
                    }}
                  />
                </View>
              </View>
            ) : null}
          </View>
        ))}
      </View>

      {canReceive ? (
        <View className="mb-4">
          <Button
            label="Mal Kabulü Onayla"
            variant="primary"
            onPress={handleConfirmReceipt}
          />
        </View>
      ) : null}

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
