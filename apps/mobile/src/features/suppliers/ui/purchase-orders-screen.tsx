import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { useAuthSession } from '@/features/auth';
import {
  formatMinorMoneyTr,
  parseMajorMoneyInput,
  type Product,
  useCatalogRepositories,
} from '@/features/catalog';
import { useInventoryRepository } from '@/features/inventory';
import {
  compareSupplierPricesForProduct,
  type ReorderSuggestion,
  suggestReorderQuantities,
} from '@/features/suppliers/domain/analytics';
import {
  type ProductSupplierLink,
  type PurchaseOrder,
  PURCHASE_ORDER_STATUS_LABELS_TR,
  type Supplier,
} from '@/features/suppliers/domain/entities';
import { formatQuantity, parseQuantity } from '@/shared/domain/quantity';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

import { useSupplierRepositories } from './supplier-provider';

export function PurchaseOrdersScreen() {
  const router = useRouter();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const user = useAuthSession((s) => s.user);
  const { supplierRepo, purchaseOrderRepo } = useSupplierRepositories();
  const { productRepo } = useCatalogRepositories();
  const inventoryRepo = useInventoryRepository();

  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [links, setLinks] = useState<ProductSupplierLink[]>([]);
  const [suggestions, setSuggestions] = useState<ReorderSuggestion[]>([]);

  const [showNewForm, setShowNewForm] = useState(false);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [qtyText, setQtyText] = useState('10');
  const [unitCostText, setUnitCostText] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const refresh = useCallback(() => {
    if (!activeOrganizationId) {
      return;
    }
    const nextOrders = purchaseOrderRepo.listPurchaseOrders(activeOrganizationId, 100);
    const nextSuppliers = supplierRepo.listSuppliers(activeOrganizationId, false);
    const nextProducts = productRepo.list(activeOrganizationId, { includeArchived: false });
    const nextLinks = supplierRepo.listAllProductSupplierLinks(activeOrganizationId);
    const balances = inventoryRepo.listBalancesForOrganization(activeOrganizationId);

    const supplierNames: Record<string, string> = {};
    for (const s of nextSuppliers) {
      supplierNames[s.id] = s.name;
    }

    setOrders(nextOrders);
    setSuppliers(nextSuppliers);
    setProducts(nextProducts);
    setLinks(nextLinks);
    setSuggestions(
      suggestReorderQuantities({
        products: nextProducts,
        balancesByProductId: balances,
        productSupplierLinks: nextLinks,
        supplierNamesById: supplierNames,
      }),
    );

    if (!selectedSupplierId && nextSuppliers[0]) {
      setSelectedSupplierId(nextSuppliers[0].id);
    }
    if (!selectedProductId && nextProducts[0]) {
      setSelectedProductId(nextProducts[0].id);
    }
  }, [
    activeOrganizationId,
    inventoryRepo,
    productRepo,
    purchaseOrderRepo,
    selectedProductId,
    selectedSupplierId,
    supplierRepo,
  ]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  const supplierNamesById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const s of suppliers) {
      map[s.id] = s.name;
    }
    return map;
  }, [suppliers]);

  const priceComparison = useMemo(() => {
    if (!selectedProductId) {
      return [];
    }
    const productLinks = links.filter((l) => l.productId === selectedProductId);
    return compareSupplierPricesForProduct(productLinks, supplierNamesById);
  }, [links, selectedProductId, supplierNamesById]);

  const handleCreateOrder = () => {
    if (!activeOrganizationId || !selectedSupplierId || !selectedProductId) {
      setErrorMessage('Lütfen tedarikçi ve ürün seçin.');
      return;
    }
    setErrorMessage(null);
    try {
      const orderedQuantityMilli = parseQuantity(qtyText);
      const selectedProduct = products.find((p) => p.id === selectedProductId);
      const unitCostMinor = unitCostText.trim()
        ? parseMajorMoneyInput(unitCostText)
        : (selectedProduct?.purchasePriceMinor ?? 0);

      const created = purchaseOrderRepo.createPurchaseOrder({
        organizationId: activeOrganizationId,
        supplierId: selectedSupplierId,
        items: [{ productId: selectedProductId, orderedQuantityMilli, unitCostMinor }],
        createdBy: user?.id ?? null,
      });

      setShowNewForm(false);
      router.push({
        pathname: '/suppliers/orders/[orderId]',
        params: { orderId: created.order.id },
      });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Sipariş oluşturulamadı.');
    }
  };

  const handleCreateFromSuggestion = (suggestion: ReorderSuggestion) => {
    const supplierId = suggestion.suggestedSupplierId ?? selectedSupplierId ?? suppliers[0]?.id;
    if (!activeOrganizationId || !supplierId) {
      setErrorMessage('Sipariş oluşturmak için önce en az bir tedarikçi ekleyin.');
      return;
    }
    setErrorMessage(null);
    try {
      const created = purchaseOrderRepo.createPurchaseOrder({
        organizationId: activeOrganizationId,
        supplierId,
        items: [
          {
            productId: suggestion.product.id,
            orderedQuantityMilli: suggestion.suggestedQuantityMilli,
            unitCostMinor: suggestion.suggestedUnitCostMinor,
          },
        ],
        note: 'Kritik stok sipariş önerisi',
        createdBy: user?.id ?? null,
      });
      router.push({
        pathname: '/suppliers/orders/[orderId]',
        params: { orderId: created.order.id },
      });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Sipariş oluşturulamadı.');
    }
  };

  return (
    <Screen title="Satın Alma Siparişleri" subtitle="Sipariş önerileri, fiyat karşılaştırma ve mal kabul">
      {errorMessage ? (
        <View
          accessibilityRole="alert"
          className="mb-4 rounded-md border border-danger bg-surface-raised p-3">
          <Text variant="label" className="text-danger">
            {errorMessage}
          </Text>
        </View>
      ) : null}

      <View className="mb-4">
        <Button
          label={showNewForm ? 'Formu Kapat' : '+ Yeni Satın Alma Siparişi'}
          variant="primary"
          onPress={() => {
            setShowNewForm((prev) => !prev);
          }}
        />
      </View>

      {showNewForm ? (
        <View className="mb-6 rounded-md border border-border bg-surface-raised p-4">
          <Text variant="heading" className="mb-3">
            Yeni Sipariş
          </Text>

          <Text variant="label" className="mb-2">
            Tedarikçi
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-3" contentContainerStyle={{ gap: 8 }}>
            {suppliers.map((sup) => {
              const isSelected = sup.id === selectedSupplierId;
              return (
                <Pressable
                  key={sup.id}
                  accessibilityRole="button"
                  onPress={() => {
                    setSelectedSupplierId(sup.id);
                  }}
                  className={`min-h-[40px] justify-center rounded-full border px-3 py-1 ${
                    isSelected ? 'border-primary bg-primary' : 'border-border bg-surface'
                  }`}>
                  <Text
                    variant="caption"
                    className={isSelected ? 'font-semibold text-primary-contrast' : ''}>
                    {sup.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text variant="label" className="mb-2">
            Ürün
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-3" contentContainerStyle={{ gap: 8 }}>
            {products.map((prod) => {
              const isSelected = prod.id === selectedProductId;
              return (
                <Pressable
                  key={prod.id}
                  accessibilityRole="button"
                  onPress={() => {
                    setSelectedProductId(prod.id);
                  }}
                  className={`min-h-[40px] justify-center rounded-full border px-3 py-1 ${
                    isSelected ? 'border-primary bg-primary' : 'border-border bg-surface'
                  }`}>
                  <Text
                    variant="caption"
                    className={isSelected ? 'font-semibold text-primary-contrast' : ''}>
                    {prod.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {priceComparison.length > 0 ? (
            <View className="mb-3 rounded-sm border border-border bg-surface p-3">
              <Text variant="caption" muted className="mb-1">
                Tedarikçi Fiyat Karşılaştırması
              </Text>
              {priceComparison.map((entry) => (
                <View key={entry.supplierId} className="flex-row justify-between py-1">
                  <Text variant="caption">
                    {`${entry.supplierName}${entry.isLowestPrice ? ' (En Uygun)' : ''}`}
                  </Text>
                  <Text
                    variant="caption"
                    className={entry.isLowestPrice ? 'font-semibold text-success' : ''}>
                    {formatMinorMoneyTr(entry.lastPurchasePriceMinor)}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          <TextField
            label="Sipariş Miktarı"
            placeholder="10"
            keyboardType="decimal-pad"
            value={qtyText}
            onChangeText={setQtyText}
          />
          <TextField
            label="Birim Alış Maliyeti (₺, isteğe bağlı)"
            placeholder="0,00"
            keyboardType="decimal-pad"
            value={unitCostText}
            onChangeText={setUnitCostText}
          />
          <Button label="Siparişi Oluştur" variant="primary" onPress={handleCreateOrder} />
        </View>
      ) : null}

      {suggestions.length > 0 ? (
        <View className="mb-6">
          <Text variant="heading" className="mb-2">
            Sipariş Önerileri ({suggestions.length})
          </Text>
          <View className="gap-2">
            {suggestions.map((sug) => (
              <View
                key={sug.product.id}
                className="rounded-md border border-warning bg-surface-raised p-3">
                <Text variant="label" className="font-semibold">
                  {sug.product.name}
                </Text>
                <Text variant="caption" muted className="mt-1">
                  {`Mevcut: ${formatQuantity(sug.currentStockMilli)} · Önerilen: ${formatQuantity(sug.suggestedQuantityMilli)}${
                    sug.suggestedSupplierName ? ` · ${sug.suggestedSupplierName}` : ''
                  }`}
                </Text>
                <View className="mt-2">
                  <Button
                    label="Öneriden Sipariş Oluştur"
                    variant="secondary"
                    onPress={() => {
                      handleCreateFromSuggestion(sug);
                    }}
                  />
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <Text variant="heading" className="mb-2">
        Tüm Siparişler ({orders.length})
      </Text>
      <View className="mb-6 gap-2">
        {orders.map((order) => (
          <Pressable
            key={order.id}
            accessibilityRole="button"
            onPress={() => {
              router.push({
                pathname: '/suppliers/orders/[orderId]',
                params: { orderId: order.id },
              });
            }}
            className="min-h-[60px] rounded-md border border-border bg-surface-raised p-4 active:opacity-80">
            <View className="flex-row items-center justify-between">
              <View className="flex-1">
                <Text variant="heading">{order.orderNumber}</Text>
                <Text variant="caption" muted className="mt-1">
                  {`${supplierNamesById[order.supplierId] ?? 'Tedarikçi'} · ${PURCHASE_ORDER_STATUS_LABELS_TR[order.status]}`}
                </Text>
              </View>
              <Text variant="heading" className="text-primary">
                {formatMinorMoneyTr(order.totalMinor)}
              </Text>
            </View>
          </Pressable>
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
