import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { useAuthSession } from '@/features/auth';
import {
  formatMinorMoneyTr,
  parseMajorMoneyInput,
  type Product,
  PRODUCT_UNIT_SHORT_TR,
  useCatalogRepositories,
} from '@/features/catalog';
import {
  type InventoryBalance,
  STOCK_MOVEMENT_LABELS_TR,
  type StockMovement,
} from '@/features/inventory/domain/entities';
import { formatQuantity, parseQuantity } from '@/shared/domain/quantity';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

import { useInventoryRepository } from './inventory-provider';

type ManualKind = 'stock_in' | 'stock_out' | 'adjustment' | 'count';

const MOVEMENT_OPTIONS: { key: ManualKind; label: string }[] = [
  { key: 'stock_in', label: 'Stok Girişi' },
  { key: 'stock_out', label: 'Stok Çıkışı' },
  { key: 'adjustment', label: 'Düzeltme (+/-)' },
  { key: 'count', label: 'Stok Sayımı' },
];

export function StockMovementsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ productId?: string }>();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const user = useAuthSession((s) => s.user);
  const { productRepo } = useCatalogRepositories();
  const inventoryRepo = useInventoryRepository();

  const [products, setProducts] = useState<Product[]>([]);
  const [balances, setBalances] = useState<Record<string, InventoryBalance>>({});
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(
    params.productId ?? null,
  );
  const [movementKind, setMovementKind] = useState<ManualKind>('stock_in');
  const [quantityText, setQuantityText] = useState('');
  const [unitCostText, setUnitCostText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const refreshData = useCallback(() => {
    if (!activeOrganizationId) {
      return;
    }
    const nextProducts = productRepo.list(activeOrganizationId, { includeArchived: false });
    const nextBalances = inventoryRepo.listBalancesForOrganization(activeOrganizationId);
    const activeId = selectedProductId ?? nextProducts[0]?.id ?? null;
    const nextMovements = inventoryRepo.listMovements(
      activeOrganizationId,
      activeId ?? undefined,
      50,
    );
    setProducts(nextProducts);
    setBalances(nextBalances);
    if (!selectedProductId && activeId) {
      setSelectedProductId(activeId);
    }
    setMovements(nextMovements);
  }, [activeOrganizationId, inventoryRepo, productRepo, selectedProductId]);

  useFocusEffect(
    useCallback(() => {
      refreshData();
    }, [refreshData]),
  );

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) ?? null,
    [products, selectedProductId],
  );

  const selectedBalance = selectedProductId ? balances[selectedProductId] : undefined;

  const handleSaveMovement = () => {
    if (!activeOrganizationId || !selectedProduct) {
      setErrorMessage('Lütfen önce bir ürün seçin.');
      return;
    }

    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const parsedQty = parseQuantity(quantityText);
      const createdBy = user?.id ?? null;
      const note = noteText.trim() || null;

      if (movementKind === 'stock_in') {
        const unitCostMinor = unitCostText.trim()
          ? parseMajorMoneyInput(unitCostText)
          : selectedProduct.purchasePriceMinor;
        inventoryRepo.recordMovement({
          kind: 'stock_in',
          organizationId: activeOrganizationId,
          productId: selectedProduct.id,
          quantityMilli: parsedQty,
          unitCostMinor,
          note,
          createdBy,
        });
      } else if (movementKind === 'stock_out') {
        inventoryRepo.recordMovement({
          kind: 'stock_out',
          organizationId: activeOrganizationId,
          productId: selectedProduct.id,
          quantityMilli: parsedQty,
          note,
          createdBy,
        });
      } else if (movementKind === 'adjustment') {
        inventoryRepo.recordMovement({
          kind: 'adjustment',
          organizationId: activeOrganizationId,
          productId: selectedProduct.id,
          quantityDeltaMilli: parsedQty,
          note,
          createdBy,
        });
      } else {
        inventoryRepo.recordMovement({
          kind: 'count',
          organizationId: activeOrganizationId,
          productId: selectedProduct.id,
          countedStockMilli: parsedQty,
          note,
          createdBy,
        });
      }

      setQuantityText('');
      setUnitCostText('');
      setNoteText('');
      setSuccessMessage('Stok hareketi kaydedildi.');
      refreshData();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Stok hareketi kaydedilemedi.');
    }
  };

  return (
    <Screen title="Stok Hareketleri" subtitle="Giriş, çıkış, sayım ve hareket defteri">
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

      <Text variant="label" className="mb-2">
        Ürün seçin
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="mb-4"
        contentContainerStyle={{ gap: 8 }}>
        {products.map((product) => {
          const isSelected = product.id === selectedProductId;
          return (
            <Pressable
              key={product.id}
              accessibilityRole="button"
              onPress={() => {
                setSelectedProductId(product.id);
              }}
              className={`min-h-[42px] justify-center rounded-full border px-3 py-1 ${
                isSelected ? 'border-primary bg-primary' : 'border-border bg-surface-raised'
              }`}>
              <Text
                variant="caption"
                className={isSelected ? 'font-semibold text-primary-contrast' : ''}>
                {product.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {selectedProduct ? (
        <View className="mb-4 rounded-md border border-border bg-surface-raised p-4">
          <Text variant="heading">{selectedProduct.name}</Text>
          <View className="mt-2 flex-row justify-between">
            <View>
              <Text variant="caption" muted>
                Mevcut Stok
              </Text>
              <Text variant="heading" className="text-primary">
                {`${formatQuantity(selectedBalance?.currentStockMilli ?? 0)} ${PRODUCT_UNIT_SHORT_TR[selectedProduct.unit]}`}
              </Text>
            </View>
            <View className="items-end">
              <Text variant="caption" muted>
                Ort. Maliyet
              </Text>
              <Text variant="heading">
                {formatMinorMoneyTr(selectedBalance?.avgCostMinor ?? 0)}
              </Text>
            </View>
          </View>
        </View>
      ) : null}

      <View className="mb-6 rounded-md border border-border bg-surface-raised p-4">
        <Text variant="heading" className="mb-3">
          Yeni Stok Hareketi
        </Text>

        <View className="mb-4 flex-row flex-wrap gap-2">
          {MOVEMENT_OPTIONS.map((opt) => {
            const isSelected = movementKind === opt.key;
            return (
              <Pressable
                key={opt.key}
                accessibilityRole="button"
                onPress={() => {
                  setMovementKind(opt.key);
                }}
                className={`min-h-[42px] justify-center rounded-md border px-3 py-1 ${
                  isSelected ? 'border-primary bg-primary' : 'border-border bg-surface'
                }`}>
                <Text
                  variant="caption"
                  className={isSelected ? 'font-semibold text-primary-contrast' : ''}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <TextField
          label={
            movementKind === 'count'
              ? 'Sayılan Toplam Miktar'
              : movementKind === 'adjustment'
                ? 'Düzeltme Farkı (örn. 5 veya -2)'
                : 'Miktar'
          }
          placeholder="Örn. 10 veya 0,750"
          keyboardType="decimal-pad"
          value={quantityText}
          onChangeText={setQuantityText}
        />

        {movementKind === 'stock_in' ? (
          <TextField
            label="Birim Alış Maliyeti (₺, isteğe bağlı)"
            placeholder={
              selectedProduct
                ? `Varsayılan: ${formatMinorMoneyTr(selectedProduct.purchasePriceMinor)}`
                : '0,00'
            }
            keyboardType="decimal-pad"
            value={unitCostText}
            onChangeText={setUnitCostText}
          />
        ) : null}

        <TextField
          label="Açıklama (İsteğe bağlı)"
          placeholder="Örn. İrsaliye girişi veya raf sayımı"
          value={noteText}
          onChangeText={setNoteText}
        />

        <Button label="Hareketi Kaydet" variant="primary" onPress={handleSaveMovement} />
      </View>

      <Text variant="heading" className="mb-2">
        Son Hareketler
      </Text>
      <View className="mb-6 gap-2">
        {movements.length === 0 ? (
          <View className="rounded-md border border-border bg-surface-raised p-4">
            <Text variant="body" muted>
              Bu ürün için henüz stok hareketi bulunmuyor.
            </Text>
          </View>
        ) : (
          movements.map((mov) => (
            <View
              key={mov.id}
              className="flex-row items-center justify-between rounded-md border border-border bg-surface-raised p-3">
              <View className="flex-1">
                <Text variant="label">{STOCK_MOVEMENT_LABELS_TR[mov.movementType]}</Text>
                <Text variant="caption" muted>
                  {mov.note ?? 'Hareket kaydı'}
                </Text>
              </View>
              <View className="items-end">
                <Text
                  variant="label"
                  className={
                    mov.quantityDeltaMilli >= 0 ? 'font-semibold text-success' : 'font-semibold text-danger'
                  }>
                  {`${mov.quantityDeltaMilli > 0 ? '+' : ''}${formatQuantity(mov.quantityDeltaMilli)}`}
                </Text>
                <Text variant="caption" muted>
                  {`Maliyet: ${formatMinorMoneyTr(mov.unitCostMinor)}`}
                </Text>
              </View>
            </View>
          ))
        )}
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
