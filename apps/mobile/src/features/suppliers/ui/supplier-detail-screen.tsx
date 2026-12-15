import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import { useAuthSession } from '@/features/auth';
import { formatMinorMoneyTr, parseMajorMoneyInput, useCatalogRepositories } from '@/features/catalog';
import {
  type ProductSupplierLink,
  type PurchasePriceHistoryEntry,
  type Supplier,
  type SupplierDebtSummary,
  type SupplierPayment,
  SUPPLIER_PAYMENT_METHOD_LABELS_TR,
  SUPPLIER_PAYMENT_METHODS,
  type SupplierPaymentMethod,
} from '@/features/suppliers/domain/entities';
import { formatQuantity } from '@/shared/domain/quantity';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

import { useSupplierRepositories } from './supplier-provider';

export function SupplierDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ supplierId: string }>();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const user = useAuthSession((s) => s.user);
  const { supplierRepo } = useSupplierRepositories();
  const { productRepo } = useCatalogRepositories();

  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [debt, setDebt] = useState<SupplierDebtSummary>({
    totalReceivedMinor: 0,
    totalPaidMinor: 0,
    remainingDebtMinor: 0,
  });
  const [payments, setPayments] = useState<SupplierPayment[]>([]);
  const [links, setLinks] = useState<ProductSupplierLink[]>([]);
  const [priceHistory, setPriceHistory] = useState<PurchasePriceHistoryEntry[]>([]);
  const [productNames, setProductNames] = useState<Record<string, string>>({});

  const [paymentAmountText, setPaymentAmountText] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<SupplierPaymentMethod>('bank_transfer');
  const [paymentNote, setPaymentNote] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const refresh = useCallback(() => {
    if (!activeOrganizationId || !params.supplierId) {
      return;
    }
    const found = supplierRepo.findSupplierById(activeOrganizationId, params.supplierId);
    setSupplier(found);
    setDebt(supplierRepo.getSupplierDebtSummary(activeOrganizationId, params.supplierId));
    setPayments(supplierRepo.listPaymentsForSupplier(activeOrganizationId, params.supplierId));
    setLinks(supplierRepo.listProductSuppliersForSupplier(activeOrganizationId, params.supplierId));
    setPriceHistory(supplierRepo.listPriceHistoryForSupplier(activeOrganizationId, params.supplierId, 20));

    const nameMap: Record<string, string> = {};
    for (const prod of productRepo.list(activeOrganizationId, { includeArchived: true })) {
      nameMap[prod.id] = prod.name;
    }
    setProductNames(nameMap);
  }, [activeOrganizationId, params.supplierId, productRepo, supplierRepo]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const handleRecordPayment = () => {
    if (!activeOrganizationId || !supplier) {
      return;
    }
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const amountMinor = parseMajorMoneyInput(paymentAmountText);
      supplierRepo.recordSupplierPayment({
        organizationId: activeOrganizationId,
        supplierId: supplier.id,
        amountMinor,
        method: paymentMethod,
        note: paymentNote.trim() || null,
        createdBy: user?.id ?? null,
      });
      setPaymentAmountText('');
      setPaymentNote('');
      setSuccessMessage('Tedarikçi ödemesi kaydedildi.');
      refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Ödeme kaydedilemedi.');
    }
  };

  if (!supplier) {
    return (
      <Screen title="Tedarikçi Detayı">
        <Text variant="body" muted>
          Tedarikçi bulunamadı.
        </Text>
      </Screen>
    );
  }

  return (
    <Screen
      title={supplier.name}
      subtitle={[supplier.contactName, supplier.phone].filter(Boolean).join(' · ') || 'Tedarikçi kartı'}>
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
        <Text variant="heading" className="mb-2">
          Cari Borç Özeti
        </Text>
        <View className="flex-row justify-between">
          <Text variant="body" muted>
            Toplam Mal Kabul
          </Text>
          <Text variant="body">{formatMinorMoneyTr(debt.totalReceivedMinor)}</Text>
        </View>
        <View className="mt-1 flex-row justify-between">
          <Text variant="body" muted>
            Toplam Ödenen
          </Text>
          <Text variant="body">{formatMinorMoneyTr(debt.totalPaidMinor)}</Text>
        </View>
        <View className="mt-2 flex-row justify-between border-t border-border pt-2">
          <Text variant="heading">Kalan Borç</Text>
          <Text
            variant="heading"
            className={debt.remainingDebtMinor > 0 ? 'text-danger' : 'text-success'}>
            {formatMinorMoneyTr(debt.remainingDebtMinor)}
          </Text>
        </View>
      </View>

      <View className="mb-4 flex-row gap-2">
        <View className="flex-1">
          <Button
            label="Bilgileri Düzenle"
            variant="secondary"
            onPress={() => {
              router.push({
                pathname: '/suppliers/form',
                params: { supplierId: supplier.id },
              });
            }}
          />
        </View>
        <View className="flex-1">
          <Button
            label="Siparişlere Git"
            variant="primary"
            onPress={() => {
              router.push('/suppliers/orders');
            }}
          />
        </View>
      </View>

      <View className="mb-6 rounded-md border border-border bg-surface-raised p-4">
        <Text variant="heading" className="mb-3">
          Ödeme Kaydet
        </Text>
        <TextField
          label="Ödeme Tutarı (₺)"
          placeholder="0,00"
          keyboardType="decimal-pad"
          value={paymentAmountText}
          onChangeText={setPaymentAmountText}
        />
        <View className="mb-3 flex-row flex-wrap gap-2">
          {SUPPLIER_PAYMENT_METHODS.map((m) => {
            const isSelected = paymentMethod === m;
            return (
              <Pressable
                key={m}
                accessibilityRole="button"
                onPress={() => {
                  setPaymentMethod(m);
                }}
                className={`min-h-[40px] justify-center rounded-md border px-3 py-1 ${
                  isSelected ? 'border-primary bg-primary' : 'border-border bg-surface'
                }`}>
                <Text
                  variant="caption"
                  className={isSelected ? 'font-semibold text-primary-contrast' : ''}>
                  {SUPPLIER_PAYMENT_METHOD_LABELS_TR[m]}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <TextField
          label="Açıklama (İsteğe bağlı)"
          placeholder="Örn. Fatura ödemesi"
          value={paymentNote}
          onChangeText={setPaymentNote}
        />
        <Button label="Ödemeyi Kaydet" variant="primary" onPress={handleRecordPayment} />
      </View>

      <Text variant="heading" className="mb-2">
        Tedarik Edilen Ürünler ({links.length})
      </Text>
      <View className="mb-6 gap-2">
        {links.length === 0 ? (
          <View className="rounded-md border border-border bg-surface-raised p-3">
            <Text variant="body" muted>
              Bu tedarikçiden henüz ürün alımı yapılmadı.
            </Text>
          </View>
        ) : (
          links.map((link) => (
            <View
              key={link.id}
              className="flex-row items-center justify-between rounded-md border border-border bg-surface-raised p-3">
              <Text variant="label" className="flex-1">
                {productNames[link.productId] ?? link.productId}
              </Text>
              <Text variant="label" className="font-semibold text-primary">
                {formatMinorMoneyTr(link.lastPurchasePriceMinor)}
              </Text>
            </View>
          ))
        )}
      </View>

      <Text variant="heading" className="mb-2">
        Alış Fiyatı Geçmişi ({priceHistory.length})
      </Text>
      <View className="mb-6 gap-2">
        {priceHistory.map((h) => (
          <View
            key={h.id}
            className="flex-row items-center justify-between rounded-md border border-border bg-surface-raised p-3">
            <View className="flex-1">
              <Text variant="label">{productNames[h.productId] ?? h.productId}</Text>
              <Text variant="caption" muted>
                {`Miktar: ${formatQuantity(h.quantityMilli)}`}
              </Text>
            </View>
            <Text variant="label" className="font-semibold">
              {formatMinorMoneyTr(h.unitCostMinor)}
            </Text>
          </View>
        ))}
      </View>

      <Text variant="heading" className="mb-2">
        Ödeme Geçmişi ({payments.length})
      </Text>
      <View className="mb-6 gap-2">
        {payments.map((p) => (
          <View
            key={p.id}
            className="flex-row items-center justify-between rounded-md border border-border bg-surface-raised p-3">
            <View className="flex-1">
              <Text variant="label">{SUPPLIER_PAYMENT_METHOD_LABELS_TR[p.method]}</Text>
              {p.note ? (
                <Text variant="caption" muted>
                  {p.note}
                </Text>
              ) : null}
            </View>
            <Text variant="label" className="font-semibold text-success">
              {formatMinorMoneyTr(p.amountMinor)}
            </Text>
          </View>
        ))}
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
