import { useFocusEffect, useRouter } from 'expo-router';
import { PackagePlus, Plus, ScanBarcode, Search } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';

import { useAuthSession } from '@/features/auth';
import { type Category, type Product, PRODUCT_UNIT_SHORT_TR } from '@/features/catalog/domain/entities';
import { formatMinorMoneyTr } from '@/features/catalog/domain/money-input';
import { type InventoryBalance, useInventoryRepository } from '@/features/inventory';
import { formatQuantity } from '@/shared/domain/quantity';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';

import { useCatalogRepositories } from './catalog-provider';

export function ProductsListScreen() {
  const router = useRouter();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const repos = useCatalogRepositories();
  const inventoryRepo = useInventoryRepository();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [balances, setBalances] = useState<Record<string, InventoryBalance>>({});

  const refreshCatalog = useCallback(() => {
    if (!activeOrganizationId) {
      setProducts([]);
      setCategories([]);
      setBalances({});
      return;
    }
    const nextCategories = repos.categoryRepo.listForOrganization(activeOrganizationId, false);
    const nextProducts = repos.productRepo.list(activeOrganizationId, {
      query: searchQuery,
      categoryId: selectedCategoryId,
      onlyArchived: showArchived,
    });
    const nextBalances = inventoryRepo.listBalancesForOrganization(activeOrganizationId);
    setCategories(nextCategories);
    setProducts(nextProducts);
    setBalances(nextBalances);
  }, [activeOrganizationId, inventoryRepo, repos, searchQuery, selectedCategoryId, showArchived]);

  useFocusEffect(
    useCallback(() => {
      refreshCatalog();
    }, [refreshCatalog]),
  );

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categories) {
      map.set(cat.id, cat.name);
    }
    return map;
  }, [categories]);

  const hasFilters = Boolean(searchQuery.trim() || selectedCategoryId || showArchived);

  return (
    <Screen title="Ürünler" subtitle="Katalog, fiyat ve barkod yönetimi" scroll={false}>
      <View className="mb-3 flex-row gap-2">
        <View className="flex-1">
          <Button
            label="Barkod Tara"
            variant="secondary"
            icon={<ScanBarcode size={18} color="#146CDC" />}
            onPress={() => {
              router.push('/products/scan');
            }}
          />
        </View>
        <View className="flex-1">
          <Button
            label="Stok Giriş"
            variant="secondary"
            icon={<PackagePlus size={18} color="#146CDC" />}
            onPress={() => {
              router.push('/inventory/movements');
            }}
          />
        </View>
        <View className="flex-1">
          <Button
            label="Yeni Ürün"
            variant="primary"
            icon={<Plus size={18} color="#FFFFFF" />}
            onPress={() => {
              router.push('/products/form');
            }}
          />
        </View>
      </View>

      <View className="mb-3 min-h-[48px] flex-row items-center rounded-md border border-border bg-surface-raised px-3">
        <Search size={18} color="#8A8F98" />
        <TextInput
          accessibilityLabel="Ürün ara"
          placeholder="Ürün adı, barkod veya SKU ara..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          autoCapitalize="none"
          autoCorrect={false}
          className="ml-2 flex-1 py-3 text-body text-content placeholder:text-content-muted"
        />
        {searchQuery ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Aramayı temizle"
            onPress={() => {
              setSearchQuery('');
            }}
            className="px-2 py-2">
            <Text variant="caption" className="font-semibold text-primary">
              Temizle
            </Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="mb-3 max-h-[44px]"
        contentContainerStyle={{ gap: 8, alignItems: 'center' }}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setSelectedCategoryId(null);
          }}
          className={`min-h-[38px] justify-center rounded-full border px-3 py-1 ${
            selectedCategoryId === null
              ? 'border-primary bg-primary'
              : 'border-border bg-surface-raised'
          }`}>
          <Text
            variant="caption"
            className={
              selectedCategoryId === null ? 'font-semibold text-primary-contrast' : 'text-content'
            }>
            Tümü
          </Text>
        </Pressable>

        {categories.map((cat) => {
          const isSelected = selectedCategoryId === cat.id;
          return (
            <Pressable
              key={cat.id}
              accessibilityRole="button"
              onPress={() => {
                setSelectedCategoryId(isSelected ? null : cat.id);
              }}
              className={`min-h-[38px] justify-center rounded-full border px-3 py-1 ${
                isSelected ? 'border-primary bg-primary' : 'border-border bg-surface-raised'
              }`}>
              <Text
                variant="caption"
                className={isSelected ? 'font-semibold text-primary-contrast' : 'text-content'}>
                {cat.name}
              </Text>
            </Pressable>
          );
        })}

        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setShowArchived((prev) => !prev);
          }}
          className={`min-h-[38px] justify-center rounded-full border px-3 py-1 ${
            showArchived ? 'border-warning bg-warning' : 'border-border bg-surface-raised'
          }`}>
          <Text
            variant="caption"
            className={showArchived ? 'font-semibold text-primary-contrast' : 'text-content'}>
            {showArchived ? 'Arşivdekiler' : 'Arşivi Göster'}
          </Text>
        </Pressable>
      </ScrollView>

      {products.length === 0 ? (
        <View className="flex-1 justify-center">
          <EmptyState
            title={hasFilters ? 'Eşleşen ürün bulunamadı' : 'Henüz ürün eklenmedi'}
            description={
              hasFilters
                ? 'Arama kriterini veya seçili kategori filtresini temizleyebilirsiniz.'
                : 'Yeni Ürün butonuyla ürün ekleyin veya Barkod Tara ile hızlıca tanımlayın.'
            }
          />
          <View className="mt-4">
            {hasFilters ? (
              <Button
                label="Filtreleri Temizle"
                variant="secondary"
                onPress={() => {
                  setSearchQuery('');
                  setSelectedCategoryId(null);
                  setShowArchived(false);
                }}
              />
            ) : (
              <Button
                label="İlk Ürünü Ekle"
                variant="primary"
                onPress={() => {
                  router.push('/products/form');
                }}
              />
            )}
          </View>
        </View>
      ) : (
        <ScrollView className="flex-1" contentContainerStyle={{ paddingBottom: 32, gap: 10 }}>
          {products.map((product) => {
            const categoryName = product.categoryId
              ? categoryNameById.get(product.categoryId)
              : undefined;
            const stockMilli = balances[product.id]?.currentStockMilli ?? 0;
            const isOutOfStock = stockMilli <= 0;
            const isCritical =
              !isOutOfStock && product.minStockMilli > 0 && stockMilli <= product.minStockMilli;
            return (
              <Pressable
                key={product.id}
                accessibilityRole="button"
                onPress={() => {
                  router.push({
                    pathname: '/products/form',
                    params: { productId: product.id },
                  });
                }}
                className="min-h-[64px] rounded-md border border-border bg-surface-raised p-4 active:opacity-80">
                <View className="flex-row items-start justify-between gap-2">
                  <View className="flex-1">
                    <Text variant="heading">{product.name}</Text>
                    <Text variant="caption" mono muted className="mt-1">
                      {[
                        categoryName ?? null,
                        product.barcode ? `Barkod: ${product.barcode}` : null,
                        product.sku ? `SKU: ${product.sku}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Barkod/SKU tanımlı değil'}
                    </Text>
                    <View className="mt-2 flex-row items-center gap-2">
                      <Text
                        variant="caption"
                        mono
                        className={
                          isOutOfStock
                            ? 'font-semibold text-danger'
                            : isCritical
                              ? 'font-semibold text-warning'
                              : 'text-content-muted'
                        }>
                        {`Stok: ${formatQuantity(stockMilli)} ${PRODUCT_UNIT_SHORT_TR[product.unit]}`}
                      </Text>
                      {isOutOfStock ? (
                        <Text variant="caption" className="font-semibold text-danger">
                          · Stok Yok
                        </Text>
                      ) : isCritical ? (
                        <Text variant="caption" className="font-semibold text-warning">
                          · Kritik Stok
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <View className="items-end">
                    <Text variant="heading" mono className="text-primary">
                      {formatMinorMoneyTr(product.salePriceMinor, product.currency)}
                    </Text>
                    <Text variant="caption" muted className="mt-1">
                      {`${PRODUCT_UNIT_SHORT_TR[product.unit]} · KDV %${product.vatRatePercent}`}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </Screen>
  );
}
