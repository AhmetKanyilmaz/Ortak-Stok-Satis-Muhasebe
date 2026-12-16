import React, { useCallback, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';

import { useAuthSession } from '@/features/auth';
import {
  formatMinorMoneyTr,
  formatMoneyInputLive,
  parseMajorMoneyInput,
  PRODUCT_UNIT_SHORT_TR,
} from '@/features/catalog';
import {
  FINANCE_PAYMENT_METHOD_LABELS_TR,
  type CustomerLedgerEntry,
  type CustomerWithBalance,
  type FinancePaymentMethod,
} from '@/features/finance/domain/entities';
import { useFinanceRepositories } from '@/features/finance/ui/finance-provider';
import { formatQuantity } from '@/shared/domain/quantity';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

export function CustomerDetailScreen() {
  const { customerId } = useLocalSearchParams<{ customerId: string }>();
  const router = useRouter();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const user = useAuthSession((s) => s.user);
  const { customerRepository } = useFinanceRepositories();

  const [detail, setDetail] = useState<CustomerWithBalance | null>(null);
  const [ledger, setLedger] = useState<CustomerLedgerEntry[]>([]);
  const [showCollectForm, setShowCollectForm] = useState(false);
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState<FinancePaymentMethod>('cash');
  const [note, setNote] = useState('');

  const loadDetail = useCallback(() => {
    if (!activeOrganizationId || !customerId) {
      return;
    }
    setDetail(customerRepository.getCustomerWithBalance(activeOrganizationId, customerId));
    setLedger(customerRepository.getCustomerLedger(activeOrganizationId, customerId));
  }, [activeOrganizationId, customerId, customerRepository]);

  useFocusEffect(
    useCallback(() => {
      loadDetail();
    }, [loadDetail]),
  );

  const handleRecordCollection = () => {
    if (!activeOrganizationId || !customerId) {
      return;
    }
    try {
      const amountMinor = parseMajorMoneyInput(amountInput);
      if (amountMinor <= 0) {
        Alert.alert('Hata', 'Tahsilat tutarı sıfırdan büyük olmalıdır.');
        return;
      }
      customerRepository.recordCollection({
        organizationId: activeOrganizationId,
        customerId,
        amountMinor,
        method,
        note: note.trim() || null,
        createdBy: user?.id ?? null,
      });
      setAmountInput('');
      setNote('');
      setShowCollectForm(false);
      loadDetail();
    } catch (err) {
      Alert.alert('Hata', err instanceof Error ? err.message : 'Tahsilat kaydedilemedi.');
    }
  };

  const handleToggleArchive = () => {
    if (!activeOrganizationId || !detail) {
      return;
    }
    customerRepository.setCustomerArchived(
      activeOrganizationId,
      detail.customer.id,
      !detail.customer.isArchived,
    );
    router.back();
  };

  if (!activeOrganizationId || !detail) {
    return (
      <Screen>
        <EmptyState
          title="Müşteri bulunamadı"
          description="Müşteri kaydı silinmiş veya bu işletmeye ait değil."
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <View className="gap-4 pt-2">
        <View className="rounded-xl border border-border bg-surface-raised p-4">
          <Text variant="display">{detail.customer.name}</Text>
          <Text variant="caption" className="mt-1 text-content-muted">
            {detail.customer.phone ?? 'Telefon numarası yok'}
          </Text>
          {detail.customer.note ? (
            <Text variant="body" className="mt-2 text-content-muted">
              {detail.customer.note}
            </Text>
          ) : null}

          <View className="mt-4 flex-row gap-3 border-t border-border pt-3">
            <View className="flex-1">
              <Text variant="caption" className="text-content-muted">
                Veresiye Satış
              </Text>
              <Text variant="body" mono className="font-semibold">
                {formatMinorMoneyTr(detail.creditSalesMinor)}
              </Text>
            </View>
            <View className="flex-1">
              <Text variant="caption" className="text-content-muted">
                Tahsil Edilen
              </Text>
              <Text variant="body" mono className="font-semibold text-success">
                {formatMinorMoneyTr(detail.collectionsMinor)}
              </Text>
            </View>
            <View className="flex-1">
              <Text variant="caption" className="text-content-muted">
                Kalan Bakiye
              </Text>
              <Text
                variant="body"
                mono
                className={`font-semibold ${
                  detail.balanceMinor > 0 ? 'text-warning' : 'text-success'
                }`}
              >
                {formatMinorMoneyTr(detail.balanceMinor)}
              </Text>
            </View>
          </View>
        </View>

        <View className="flex-row gap-2">
          <View className="flex-1">
            <Button
              label={showCollectForm ? 'Formu Kapat' : 'Tahsilat Al'}
              onPress={() => setShowCollectForm((v) => !v)}
            />
          </View>
          <View className="flex-1">
            <Button
              label={detail.customer.isArchived ? 'Arşivden Çıkar' : 'Arşivle'}
              variant="secondary"
              onPress={handleToggleArchive}
            />
          </View>
        </View>

        {showCollectForm ? (
          <View className="gap-3 rounded-xl border border-border bg-surface-raised p-4">
            <Text variant="heading">Veresiye Tahsilatı Kaydet</Text>
            <TextField
              label="Tahsilat Tutarı (TL)"
              value={amountInput}
              onChangeText={(text) => setAmountInput(formatMoneyInputLive(text))}
              keyboardType="decimal-pad"
              placeholder="Örn. 1.500,00"
            />
            <View className="flex-row gap-2">
              {(['cash', 'card', 'bank_transfer'] as const).map((m) => {
                const active = method === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => setMethod(m)}
                    className={`flex-1 items-center rounded-lg border py-2 ${
                      active ? 'border-primary bg-primary/10' : 'border-border bg-surface'
                    }`}
                  >
                    <Text
                      variant="caption"
                      className={active ? 'font-semibold text-primary' : 'text-content-muted'}
                    >
                      {FINANCE_PAYMENT_METHOD_LABELS_TR[m]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <TextField
              label="Not (Opsiyonel)"
              value={note}
              onChangeText={setNote}
              placeholder="Örn. Kısmi ödeme"
            />
            <Button label="Tahsilatı Kaydet" onPress={handleRecordCollection} />
          </View>
        ) : null}

        <View className="gap-2.5">
          <Text variant="heading">Veresiye ve Tahsilat Geçmişi</Text>
          {ledger.length === 0 ? (
            <EmptyState
              title="Henüz işlem yok"
              description="Müşteriye yapılan veresiye satışlar ve alınan tahsilatlar burada listelenir."
            />
          ) : (
            ledger.map((entry) => {
              if (entry.kind === 'collection') {
                const col = entry.collection;
                return (
                  <View
                    key={`col-${col.id}`}
                    className="flex-row items-center justify-between rounded-xl border border-success/40 bg-surface-raised p-3.5"
                  >
                    <View className="flex-1 pr-3">
                      <Text variant="body" className="font-semibold text-success">
                        {`Tahsilat · ${FINANCE_PAYMENT_METHOD_LABELS_TR[col.method]}`}
                      </Text>
                      <Text variant="caption" className="text-content-muted">
                        {new Date(col.collectedAt).toLocaleString('tr-TR')}
                      </Text>
                      {col.note ? (
                        <Text variant="caption" className="mt-0.5 text-content-muted">
                          {col.note}
                        </Text>
                      ) : null}
                    </View>
                    <Text variant="body" mono className="font-semibold text-success">
                      +{formatMinorMoneyTr(col.amountMinor)}
                    </Text>
                  </View>
                );
              }

              return (
                <View
                  key={`sale-${entry.saleId}`}
                  className="gap-2 rounded-xl border border-border bg-surface-raised p-3.5"
                >
                  <View className="flex-row items-start justify-between gap-2">
                    <View className="flex-1">
                      <View className="flex-row items-center gap-2">
                        <Text variant="body" className="font-semibold">
                          Veresiye Satış
                        </Text>
                        {entry.status !== 'completed' ? (
                          <View className="rounded-sm bg-warning/15 px-1.5 py-0.5">
                            <Text variant="caption" className="font-semibold text-warning">
                              {entry.status === 'returned' ? 'İade Edildi' : 'Kısmi İade'}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text variant="caption" className="text-content-muted">
                        {`${entry.saleNumber} · ${new Date(entry.occurredAt).toLocaleString('tr-TR')}`}
                      </Text>
                    </View>
                    <Text variant="body" mono className="font-semibold text-warning">
                      {formatMinorMoneyTr(entry.creditAmountMinor)}
                    </Text>
                  </View>

                  {entry.items.length > 0 ? (
                    <View className="gap-1.5 border-t border-border pt-2">
                      {entry.items.map((line) => {
                        const qtyStr = `${formatQuantity(line.quantityMilli)} ${PRODUCT_UNIT_SHORT_TR[line.unit]}`;
                        const showUnitPrice = line.quantityMilli > 1000;
                        return (
                          <View key={line.id} className="gap-0.5">
                            <View className="flex-row items-center justify-between gap-2">
                              <Text variant="caption" className="flex-1 text-content">
                                {`${qtyStr} ${line.productName}`}
                              </Text>
                              <Text variant="caption" mono className="font-semibold text-content">
                                {formatMinorMoneyTr(line.lineTotalMinor)}
                              </Text>
                            </View>
                            <View className="flex-row items-center gap-2">
                              {showUnitPrice ? (
                                <Text variant="caption" mono muted>
                                  {`Birim: ${formatMinorMoneyTr(line.unitPriceMinor)}`}
                                </Text>
                              ) : null}
                              {line.returnedQuantityMilli > 0 ? (
                                <Text variant="caption" mono className="text-warning">
                                  {`İade: ${formatQuantity(line.returnedQuantityMilli)} ${PRODUCT_UNIT_SHORT_TR[line.unit]}`}
                                </Text>
                              ) : null}
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </View>
      </View>
    </Screen>
  );
}
