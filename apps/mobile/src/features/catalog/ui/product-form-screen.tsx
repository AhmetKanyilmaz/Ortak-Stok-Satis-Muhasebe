import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScanBarcode } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, View } from 'react-native';

import { useAuthSession } from '@/features/auth';
import {
  type Category,
  PRODUCT_UNIT_LABELS_TR,
  PRODUCT_UNITS,
  VAT_RATES,
} from '@/features/catalog/domain/entities';
import {
  formatMinorMoneyInput,
  formatMoneyInputLive,
  parseMajorMoneyInput,
} from '@/features/catalog/domain/money-input';
import {
  type ProductFormValues,
  productFormSchema,
} from '@/features/catalog/domain/validation';
import { useInventoryRepository } from '@/features/inventory';
import { formatQuantity, parseQuantity } from '@/shared/domain/quantity';
import { createZodResolver } from '@/shared/lib/zod-resolver';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

import { useCatalogRepositories } from './catalog-provider';

export function ProductFormScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ productId?: string; barcode?: string }>();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const user = useAuthSession((s) => s.user);
  const repos = useCatalogRepositories();
  const inventoryRepo = useInventoryRepository();

  const existingProduct = useMemo(() => {
    if (!activeOrganizationId || !params.productId) {
      return null;
    }
    return repos.productRepo.findById(activeOrganizationId, params.productId);
  }, [activeOrganizationId, params.productId, repos]);

  const [categories, setCategories] = useState<Category[]>(() =>
    activeOrganizationId ? repos.categoryRepo.listForOrganization(activeOrganizationId, false) : [],
  );
  const [newCategoryName, setNewCategoryName] = useState('');
  const [showNewCategoryInput, setShowNewCategoryInput] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const {
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<ProductFormValues>({
    resolver: createZodResolver(productFormSchema),
    defaultValues: {
      name: existingProduct?.name ?? '',
      barcode: params.barcode ?? existingProduct?.barcode ?? '',
      sku: existingProduct?.sku ?? '',
      categoryId: existingProduct?.categoryId ?? null,
      purchasePrice: existingProduct
        ? formatMinorMoneyInput(existingProduct.purchasePriceMinor)
        : '',
      salePrice: existingProduct ? formatMinorMoneyInput(existingProduct.salePriceMinor) : '',
      vatRatePercent: existingProduct?.vatRatePercent ?? 20,
      unit: existingProduct?.unit ?? 'piece',
      minStock: existingProduct ? formatQuantity(existingProduct.minStockMilli) : '0',
      initialStock: '',
    },
  });

  useEffect(() => {
    if (params.barcode) {
      setValue('barcode', params.barcode);
    }
  }, [params.barcode, setValue]);

  const handleQuickAddCategory = () => {
    if (!activeOrganizationId) {
      return;
    }
    const clean = newCategoryName.trim();
    if (!clean) {
      setSubmitError('Kategori adı boş olamaz.');
      return;
    }
    try {
      const created = repos.categoryRepo.create({
        organizationId: activeOrganizationId,
        name: clean,
      });
      setCategories(repos.categoryRepo.listForOrganization(activeOrganizationId, false));
      setValue('categoryId', created.id);
      setNewCategoryName('');
      setShowNewCategoryInput(false);
      setSubmitError(null);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Kategori eklenemedi.');
    }
  };

  const onSubmit = handleSubmit((values) => {
    if (!activeOrganizationId) {
      setSubmitError('Aktif işletme bulunamadı.');
      return;
    }
    setIsSaving(true);
    setSubmitError(null);

    try {
      const purchasePriceMinor = values.purchasePrice.trim()
        ? parseMajorMoneyInput(values.purchasePrice)
        : 0;
      const salePriceMinor = parseMajorMoneyInput(values.salePrice);
      const minStockMilli = values.minStock.trim() ? parseQuantity(values.minStock) : 0;
      const initialStockMilli =
        !existingProduct && values.initialStock.trim() ? parseQuantity(values.initialStock) : 0;

      const payload = {
        organizationId: activeOrganizationId,
        categoryId: values.categoryId,
        name: values.name.trim(),
        barcode: values.barcode.trim() || null,
        sku: values.sku.trim() || null,
        purchasePriceMinor,
        salePriceMinor,
        vatRatePercent: values.vatRatePercent,
        unit: values.unit,
        minStockMilli,
      };

      if (existingProduct) {
        repos.productRepo.update({ ...payload, id: existingProduct.id });
      } else {
        const created = repos.productRepo.create(payload);
        if (initialStockMilli > 0) {
          inventoryRepo.recordMovement({
            kind: 'stock_in',
            organizationId: activeOrganizationId,
            productId: created.id,
            quantityMilli: initialStockMilli,
            unitCostMinor: purchasePriceMinor,
            note: 'Başlangıç stoğu',
            createdBy: user?.id ?? null,
          });
        }
      }

      router.replace('/(tabs)/products');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Ürün kaydedilemedi.';
      if (msg.includes('UNIQUE constraint failed')) {
        setSubmitError('Bu barkod veya SKU kodu başka bir aktif üründe zaten kayıtlı.');
      } else {
        setSubmitError(msg);
      }
      setIsSaving(false);
    }
  });

  const handleToggleArchive = () => {
    if (!activeOrganizationId || !existingProduct) {
      return;
    }
    setIsSaving(true);
    try {
      repos.productRepo.setArchived(
        activeOrganizationId,
        existingProduct.id,
        !existingProduct.isArchived,
      );
      router.replace('/(tabs)/products');
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Arşivleme işlemi başarısız.');
      setIsSaving(false);
    }
  };

  return (
    <Screen
      title={existingProduct ? 'Ürünü Düzenle' : 'Yeni Ürün Ekle'}
      subtitle="Fiyatlar kuruş hassasiyetinde, miktarlar yerel SQLite ile saklanır">
      {submitError ? (
        <View
          accessibilityRole="alert"
          className="mb-4 rounded-md border border-danger bg-surface-raised p-3">
          <Text variant="label" className="text-danger">
            {submitError}
          </Text>
        </View>
      ) : null}

      <View className="rounded-md border border-border bg-surface-raised p-4">
        <Controller
          control={control}
          name="name"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="Ürün Adı"
              placeholder="Örn. Tam Yağlı Süt 1L"
              autoCapitalize="words"
              editable={!isSaving}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              errorMessage={errors.name?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="barcode"
          render={({ field: { onChange, onBlur, value } }) => (
            <View>
              <TextField
                label="Barkod (İsteğe bağlı)"
                placeholder="EAN-13, EAN-8, UPC veya Code 128"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!isSaving}
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                errorMessage={errors.barcode?.message}
              />
              <View className="-mt-2 mb-4">
                <Button
                  label="Kamerayla Barkod Tara"
                  variant="secondary"
                  icon={<ScanBarcode size={18} color="#146CDC" />}
                  disabled={isSaving}
                  onPress={() => {
                    router.push({
                      pathname: '/products/scan',
                      params: {
                        mode: 'pick',
                        ...(existingProduct ? { productId: existingProduct.id } : {}),
                      },
                    });
                  }}
                />
              </View>
            </View>
          )}
        />

        <Controller
          control={control}
          name="sku"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="Stok Kodu / SKU (İsteğe bağlı)"
              placeholder="Örn. SUT-001"
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!isSaving}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              errorMessage={errors.sku?.message}
            />
          )}
        />

        <View className="mb-4">
          <View className="mb-2 flex-row items-center justify-between">
            <Text variant="label">Kategori</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setShowNewCategoryInput((prev) => !prev);
              }}>
              <Text variant="caption" className="font-semibold text-primary">
                {showNewCategoryInput ? 'Kapat' : '+ Hızlı Kategori Ekle'}
              </Text>
            </Pressable>
          </View>

          {showNewCategoryInput ? (
            <View className="mb-3 rounded-sm border border-border bg-surface p-3">
              <TextField
                label="Yeni kategori adı"
                placeholder="Örn. İçecekler"
                value={newCategoryName}
                onChangeText={setNewCategoryName}
              />
              <Button label="Kategoriyi Ekle" variant="secondary" onPress={handleQuickAddCategory} />
            </View>
          ) : null}

          <Controller
            control={control}
            name="categoryId"
            render={({ field: { value, onChange } }) => (
              <View className="flex-row flex-wrap gap-2">
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    onChange(null);
                  }}
                  className={`min-h-[40px] justify-center rounded-full border px-3 py-1 ${
                    value === null ? 'border-primary bg-primary' : 'border-border bg-surface'
                  }`}>
                  <Text
                    variant="caption"
                    className={value === null ? 'font-semibold text-primary-contrast' : ''}>
                    Kategorisiz
                  </Text>
                </Pressable>
                {categories.map((cat) => {
                  const isSelected = value === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      accessibilityRole="button"
                      onPress={() => {
                        onChange(cat.id);
                      }}
                      className={`min-h-[40px] justify-center rounded-full border px-3 py-1 ${
                        isSelected ? 'border-primary bg-primary' : 'border-border bg-surface'
                      }`}>
                      <Text
                        variant="caption"
                        className={isSelected ? 'font-semibold text-primary-contrast' : ''}>
                        {cat.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          />
        </View>

        <View className="flex-row gap-3">
          <View className="flex-1">
            <Controller
              control={control}
              name="purchasePrice"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextField
                  label="Alış Fiyatı (₺)"
                  placeholder="0,00"
                  keyboardType="decimal-pad"
                  editable={!isSaving}
                  value={value}
                  onBlur={onBlur}
                  onChangeText={(text) => {
                    onChange(formatMoneyInputLive(text));
                  }}
                  errorMessage={errors.purchasePrice?.message}
                />
              )}
            />
          </View>
          <View className="flex-1">
            <Controller
              control={control}
              name="salePrice"
              render={({ field: { onChange, onBlur, value } }) => (
                <TextField
                  label="Satış Fiyatı (₺)"
                  placeholder="0,00"
                  keyboardType="decimal-pad"
                  editable={!isSaving}
                  value={value}
                  onBlur={onBlur}
                  onChangeText={(text) => {
                    onChange(formatMoneyInputLive(text));
                  }}
                  errorMessage={errors.salePrice?.message}
                />
              )}
            />
          </View>
        </View>

        <View className="mb-4">
          <Text variant="label" className="mb-2">
            KDV Oranı
          </Text>
          <Controller
            control={control}
            name="vatRatePercent"
            render={({ field: { value, onChange } }) => (
              <View className="gap-2">
                <View className="flex-row gap-2">
                  {VAT_RATES.map((rate) => {
                    const isSelected = value === rate;
                    return (
                      <Pressable
                        key={rate}
                        accessibilityRole="button"
                        onPress={() => {
                          onChange(rate);
                        }}
                        className={`min-h-[44px] flex-1 items-center justify-center rounded-md border ${
                          isSelected ? 'border-primary bg-primary' : 'border-border bg-surface'
                        }`}>
                        <Text
                          variant="label"
                          className={isSelected ? 'font-semibold text-primary-contrast' : ''}>
                          {`%${rate}`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <TextField
                  label="Özel KDV (%)"
                  placeholder="0 - 100"
                  keyboardType="number-pad"
                  editable={!isSaving}
                  value={String(value)}
                  onChangeText={(text) => {
                    const digits = text.replace(/\D/g, '');
                    if (!digits) {
                      onChange(0);
                      return;
                    }
                    const parsed = Number.parseInt(digits, 10);
                    onChange(Math.min(100, Math.max(0, parsed)));
                  }}
                  errorMessage={errors.vatRatePercent?.message}
                />
              </View>
            )}
          />
        </View>

        <View className="mb-4">
          <Text variant="label" className="mb-2">
            Birim
          </Text>
          <Controller
            control={control}
            name="unit"
            render={({ field: { value, onChange } }) => (
              <View className="flex-row flex-wrap gap-2">
                {PRODUCT_UNITS.map((unitKey) => {
                  const isSelected = value === unitKey;
                  return (
                    <Pressable
                      key={unitKey}
                      accessibilityRole="button"
                      onPress={() => {
                        onChange(unitKey);
                      }}
                      className={`min-h-[40px] justify-center rounded-md border px-3 py-1 ${
                        isSelected ? 'border-primary bg-primary' : 'border-border bg-surface'
                      }`}>
                      <Text
                        variant="caption"
                        className={isSelected ? 'font-semibold text-primary-contrast' : ''}>
                        {PRODUCT_UNIT_LABELS_TR[unitKey]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          />
        </View>

        <Controller
          control={control}
          name="minStock"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="Minimum Stok Uyarısı"
              placeholder="0"
              keyboardType="decimal-pad"
              editable={!isSaving}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              helperText="Ondalıklı birimler için en fazla 3 basamak girebilirsiniz (örn. 0,750)."
              errorMessage={errors.minStock?.message}
            />
          )}
        />

        {!existingProduct ? (
          <Controller
            control={control}
            name="initialStock"
            render={({ field: { onChange, onBlur, value } }) => (
              <TextField
                label="Başlangıç Stoğu (İsteğe bağlı)"
                placeholder="0"
                keyboardType="decimal-pad"
                editable={!isSaving}
                value={value}
                onBlur={onBlur}
                onChangeText={onChange}
                helperText="Girilirse alış fiyatı maliyet kabul edilerek ilk stok girişi kaydedilir."
                errorMessage={errors.initialStock?.message}
              />
            )}
          />
        ) : null}

        <Button
          label={existingProduct ? 'Değişiklikleri Kaydet' : 'Ürünü Kaydet'}
          variant="primary"
          loading={isSaving}
          onPress={() => {
            void onSubmit();
          }}
        />
      </View>

      <View className="mt-6 gap-3">
        {existingProduct ? (
          <Button
            label={existingProduct.isArchived ? 'Arşivden Çıkar' : 'Ürünü Arşivle'}
            variant="danger"
            disabled={isSaving}
            onPress={handleToggleArchive}
          />
        ) : null}

        <Button
          label="Vazgeç"
          variant="ghost"
          disabled={isSaving}
          onPress={() => {
            router.back();
          }}
        />
      </View>
    </Screen>
  );
}
