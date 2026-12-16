import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { History, Minus, Plus, ScanBarcode, Search } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, TextInput, View } from 'react-native';

import { useAuthSession } from '@/features/auth';
import {
  BarcodeScannerView,
  formatMinorMoneyTr,
  formatMoneyInputLive,
  parseMajorMoneyInput,
  type Product,
  PRODUCT_UNIT_SHORT_TR,
  useCatalogRepositories,
} from '@/features/catalog';
import { useFinanceRepositories } from '@/features/finance';
import { computeCashChange } from '@/features/pos/domain/calculations';
import { type PaymentRowMethod, type SaleSummary } from '@/features/pos/domain/entities';
import { addQuantity, formatQuantity, MILLI_PER_UNIT, subtractQuantity } from '@/shared/domain/quantity';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

import { useCart, usePosRepository } from './pos-provider';

export function PosSaleScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const user = useAuthSession((s) => s.user);
  const { productRepo } = useCatalogRepositories();
  const { customerRepository } = useFinanceRepositories();
  const posRepo = usePosRepository();

  const lines = useCart((s) => s.lines);
  const totals = useCart((s) => s.totals);
  const addOrIncrementProduct = useCart((s) => s.addOrIncrementProduct);
  const setLineQuantity = useCart((s) => s.setLineQuantity);
  const setCartDiscount = useCart((s) => s.setCartDiscount);
  const clearCart = useCart((s) => s.clearCart);

  const [searchQuery, setSearchQuery] = useState('');
  const [discountInput, setDiscountInput] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState<PaymentRowMethod>('cash');
  const [cashTenderedText, setCashTenderedText] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastCompletedSale, setLastCompletedSale] = useState<SaleSummary | null>(null);

  const customerOptions = useMemo(() => {
    if (!activeOrganizationId || !paymentModalOpen || selectedMethod !== 'credit') {
      return [];
    }
    return customerRepository.listCustomersWithBalances(activeOrganizationId);
  }, [activeOrganizationId, customerRepository, paymentModalOpen, selectedMethod]);

  const searchResults = useMemo<Product[]>(() => {
    const clean = searchQuery.trim();
    if (!activeOrganizationId || !clean) {
      return [];
    }
    return productRepo.list(activeOrganizationId, { query: clean, limit: 8 });
  }, [activeOrganizationId, productRepo, searchQuery]);

  const handleBarcodeAccepted = useCallback(
    (canonicalBarcode: string) => {
      if (!activeOrganizationId) {
        return;
      }
      const product = productRepo.findByBarcode(activeOrganizationId, canonicalBarcode);
      if (!product) {
        setScannerOpen(false);
        setErrorMessage(`${canonicalBarcode} barkoduyla kayıtlı ürün bulunamadı.`);
        return;
      }
      setErrorMessage(null);
      setLastCompletedSale(null);
      addOrIncrementProduct(product, MILLI_PER_UNIT);
    },
    [activeOrganizationId, addOrIncrementProduct, productRepo],
  );

  const handleDiscountChange = (raw: string) => {
    const formatted = formatMoneyInputLive(raw);
    setDiscountInput(formatted);
    if (!formatted.trim()) {
      setCartDiscount(0);
      return;
    }
    try {
      const minor = parseMajorMoneyInput(formatted);
      setCartDiscount(minor);
    } catch {
      // Wait for complete decimal input
    }
  };

  const previewCashChangeMinor = useMemo(() => {
    if (selectedMethod !== 'cash') {
      return 0;
    }
    if (!cashTenderedText.trim()) {
      return 0;
    }
    try {
      const tendered = parseMajorMoneyInput(cashTenderedText);
      return computeCashChange(totals.totalMinor, tendered);
    } catch {
      return null;
    }
  }, [cashTenderedText, selectedMethod, totals.totalMinor]);

  const handleCompleteSale = () => {
    if (!activeOrganizationId || lines.length === 0 || isSubmitting) {
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      let tenderedCashMinor: number | undefined;
      if (selectedMethod === 'cash') {
        tenderedCashMinor = cashTenderedText.trim()
          ? parseMajorMoneyInput(cashTenderedText)
          : totals.totalMinor;
        if (tenderedCashMinor < totals.totalMinor) {
          throw new Error('Alınan nakit tutarı satış toplamından az olamaz.');
        }
      }

      if (selectedMethod === 'credit' && !selectedCustomerId && !customerName.trim()) {
        throw new Error('Veresiye satış için kayıtlı müşteri seçin veya yeni müşteri adı girin.');
      }

      const detail = posRepo.completeSale({
        organizationId: activeOrganizationId,
        lines,
        cartDiscountMinor: totals.cartDiscountMinor,
        paymentMethod: selectedMethod,
        payments:
          totals.totalMinor > 0
            ? [{ method: selectedMethod, amountMinor: totals.totalMinor }]
            : [],
        tenderedCashMinor,
        customerId: selectedMethod === 'credit' ? selectedCustomerId : null,
        customerName: selectedMethod === 'credit' ? customerName : null,
        customerPhone: selectedMethod === 'credit' && !selectedCustomerId ? customerPhone : null,
        createdBy: user?.id ?? null,
      });

      void queryClient.invalidateQueries();
      clearCart();
      setDiscountInput('');
      setCashTenderedText('');
      setSelectedCustomerId(null);
      setCustomerName('');
      setCustomerPhone('');
      setPaymentModalOpen(false);
      setLastCompletedSale(detail.sale);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Satış tamamlanamadı.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Screen title="Hızlı Satış" subtitle="Barkod okutun veya ürün ekleyin" scroll={false}>
      <View className="mb-3 flex-row gap-2">
        <View className="flex-1">
          <Button
            label={scannerOpen ? 'Kamerayı Kapat' : 'Barkod Tara'}
            variant="primary"
            icon={<ScanBarcode size={18} color="#FFFFFF" />}
            onPress={() => {
              setScannerOpen((prev) => !prev);
            }}
          />
        </View>
        <View className="flex-1">
          <Button
            label="Satış Geçmişi"
            variant="secondary"
            icon={<History size={18} color="#146CDC" />}
            onPress={() => {
              router.push('/sales/history');
            }}
          />
        </View>
      </View>

      {lastCompletedSale ? (
        <View className="mb-3 rounded-md border border-success bg-surface-raised p-3">
          <Text variant="label" className="font-semibold text-success">
            {`Satış Tamamlandı — İşlem Özeti (${lastCompletedSale.saleNumber})`}
          </Text>
          <Text variant="caption" muted className="mt-1">
            {`Toplam: ${formatMinorMoneyTr(lastCompletedSale.totalMinor)} · Para üstü: ${formatMinorMoneyTr(lastCompletedSale.changeMinor)}`}
          </Text>
        </View>
      ) : null}

      {errorMessage ? (
        <View
          accessibilityRole="alert"
          className="mb-3 rounded-md border border-danger bg-surface-raised p-3">
          <Text variant="label" className="text-danger">
            {errorMessage}
          </Text>
        </View>
      ) : null}

      {scannerOpen ? (
        <View className="mb-3">
          <BarcodeScannerView
            onBarcodeAccepted={handleBarcodeAccepted}
            helperText="Okutulan her barkod sepete otomatik eklenir."
          />
        </View>
      ) : null}

      <View className="mb-3 min-h-[48px] flex-row items-center rounded-md border border-border bg-surface-raised px-3">
        <Search size={18} color="#8A8F98" />
        <TextInput
          accessibilityLabel="Sepete ürün ara"
          placeholder="Ürün adı, barkod veya SKU ile hızlı ekle..."
          value={searchQuery}
          onChangeText={setSearchQuery}
          autoCapitalize="none"
          autoCorrect={false}
          className="ml-2 flex-1 py-3 text-body text-content placeholder:text-content-muted"
        />
        {searchQuery ? (
          <Pressable
            accessibilityRole="button"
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

      {searchResults.length > 0 ? (
        <View className="mb-3 rounded-md border border-border bg-surface-raised">
          {searchResults.map((product, index) => (
            <Pressable
              key={product.id}
              accessibilityRole="button"
              onPress={() => {
                setLastCompletedSale(null);
                setErrorMessage(null);
                addOrIncrementProduct(product, MILLI_PER_UNIT);
                setSearchQuery('');
              }}
              className={`min-h-[48px] flex-row items-center justify-between px-3 py-2 ${
                index > 0 ? 'border-t border-border' : ''
              }`}>
              <Text variant="body" className="flex-1">
                {product.name}
              </Text>
              <Text variant="label" className="font-semibold text-primary">
                {formatMinorMoneyTr(product.salePriceMinor, product.currency)}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {lines.length === 0 ? (
        <View className="flex-1 justify-center">
          <EmptyState
            title="Sepet boş"
            description="Barkod tarayın veya yukarıdaki arama kutusundan ürün seçerek satışa başlayın."
          />
        </View>
      ) : (
        <ScrollView className="flex-1" contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>
          {totals.computedLines.map(({ line, lineNetMinor }) => (
            <View
              key={line.productId}
              className="rounded-md border border-border bg-surface-raised p-3">
              <View className="flex-row items-center justify-between">
                <View className="flex-1 pr-2">
                  <Text variant="label" className="font-semibold">
                    {line.productName}
                  </Text>
                  <Text variant="caption" muted>
                    {`${formatMinorMoneyTr(line.unitPriceMinor)} / ${PRODUCT_UNIT_SHORT_TR[line.unit]}`}
                  </Text>
                </View>

                <View className="flex-row items-center gap-2">
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Miktarı azalt"
                    onPress={() => {
                      setLineQuantity(
                        line.productId,
                        subtractQuantity(line.quantityMilli, MILLI_PER_UNIT),
                      );
                    }}
                    className="h-11 w-11 items-center justify-center rounded-md border border-border bg-surface">
                    <Minus size={18} color="#146CDC" />
                  </Pressable>

                  <Text variant="label" className="min-w-[42px] text-center font-semibold">
                    {formatQuantity(line.quantityMilli)}
                  </Text>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Miktarı artır"
                    onPress={() => {
                      setLineQuantity(
                        line.productId,
                        addQuantity(line.quantityMilli, MILLI_PER_UNIT),
                      );
                    }}
                    className="h-11 w-11 items-center justify-center rounded-md border border-border bg-surface">
                    <Plus size={18} color="#146CDC" />
                  </Pressable>
                </View>

                <Text variant="label" className="ml-3 min-w-[78px] text-right font-semibold">
                  {formatMinorMoneyTr(lineNetMinor)}
                </Text>
              </View>
            </View>
          ))}

          <View className="mt-2 rounded-md border border-border bg-surface-raised p-3">
            <TextField
              label="Sepet İndirimi (₺, isteğe bağlı)"
              placeholder="0,00"
              keyboardType="decimal-pad"
              value={discountInput}
              onChangeText={handleDiscountChange}
            />
          </View>
        </ScrollView>
      )}

      {lines.length > 0 ? (
        <View className="border-t border-primary/30 bg-surface-raised px-3 pt-2.5 pb-2">
          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-1">
              <Text variant="caption" muted>
                {`${lines.length} ürün sepette`}
              </Text>
              <Text variant="display" mono className="text-primary">
                {formatMinorMoneyTr(totals.totalMinor)}
              </Text>
            </View>
            <Button
              label="Ödemeye Geç"
              variant="success"
              onPress={() => {
                setScannerOpen(false);
                setCashTenderedText('');
                setPaymentModalOpen(true);
              }}
            />
          </View>
        </View>
      ) : null}

      <Modal
        visible={paymentModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => {
          setPaymentModalOpen(false);
        }}>
        <View className="flex-1 justify-end bg-black/50">
          <View className="rounded-t-xl border-t border-border bg-surface p-5">
            <Text variant="heading" className="mb-1">
              Ödeme Kaydı
            </Text>
            <Text variant="display" className="mb-4 text-primary">
              {formatMinorMoneyTr(totals.totalMinor)}
            </Text>

            <View className="mb-4 flex-row gap-2">
              {(
                [
                  { key: 'cash', label: 'Nakit' },
                  { key: 'card', label: 'Kart' },
                  { key: 'credit', label: 'Veresiye' },
                ] as const
              ).map((opt) => {
                const isSelected = selectedMethod === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    accessibilityRole="button"
                    onPress={() => {
                      setSelectedMethod(opt.key);
                    }}
                    className={`min-h-[48px] flex-1 items-center justify-center rounded-md border ${
                      isSelected ? 'border-primary bg-primary' : 'border-border bg-surface-raised'
                    }`}>
                    <Text
                      variant="label"
                      className={isSelected ? 'font-semibold text-primary-contrast' : ''}>
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {selectedMethod === 'cash' ? (
              <View className="mb-3">
                <TextField
                  label="Alınan Nakit (₺, boşsa tam tutar)"
                  placeholder={formatMinorMoneyTr(totals.totalMinor)}
                  keyboardType="decimal-pad"
                  value={cashTenderedText}
                  onChangeText={(text) => {
                    setCashTenderedText(formatMoneyInputLive(text));
                  }}
                />
                <View className="rounded-sm border border-border bg-surface-raised p-3">
                  <Text variant="caption" muted>
                    Para Üstü
                  </Text>
                  <Text variant="heading" className="mt-1">
                    {previewCashChangeMinor === null
                      ? 'Yetersiz tutar'
                      : formatMinorMoneyTr(previewCashChangeMinor)}
                  </Text>
                </View>
              </View>
            ) : null}

            {selectedMethod === 'credit' ? (
              <View className="mb-3 gap-2">
                {customerOptions.length > 0 ? (
                  <View className="gap-1.5">
                    <Text variant="caption" muted>
                      Kayıtlı Müşteri Seç (İsteğe bağlı)
                    </Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <View className="flex-row gap-2">
                        {customerOptions.map((item) => {
                          const isSelected = selectedCustomerId === item.customer.id;
                          return (
                            <Pressable
                              key={item.customer.id}
                              accessibilityRole="button"
                              onPress={() => {
                                if (isSelected) {
                                  setSelectedCustomerId(null);
                                  setCustomerName('');
                                } else {
                                  setSelectedCustomerId(item.customer.id);
                                  setCustomerName(item.customer.name);
                                }
                              }}
                              className={`rounded-full border px-3 py-1.5 ${
                                isSelected
                                  ? 'border-primary bg-primary/10'
                                  : 'border-border bg-surface-raised'
                              }`}>
                              <Text
                                variant="caption"
                                className={
                                  isSelected ? 'font-semibold text-primary' : 'text-content'
                                }>
                                {item.customer.name}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </ScrollView>
                  </View>
                ) : null}
                <TextField
                  label="Müşteri Adı (Zorunlu)"
                  placeholder="Örn. Mehmet Demir"
                  value={customerName}
                  onChangeText={(text) => {
                    setCustomerName(text);
                    if (selectedCustomerId) {
                      setSelectedCustomerId(null);
                    }
                  }}
                />
                {!selectedCustomerId ? (
                  <TextField
                    label="Telefon (İsteğe bağlı)"
                    placeholder="Örn. 0532 000 00 00"
                    keyboardType="phone-pad"
                    value={customerPhone}
                    onChangeText={setCustomerPhone}
                  />
                ) : null}
              </View>
            ) : null}

            <View className="mt-2 gap-2">
              <Button
                label="Satışı Tamamla"
                variant="success"
                loading={isSubmitting}
                onPress={handleCompleteSale}
              />
              <Button
                label="İptal"
                variant="ghost"
                disabled={isSubmitting}
                onPress={() => {
                  setPaymentModalOpen(false);
                }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
