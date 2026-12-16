import React, { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { useAuthSession } from '@/features/auth';
import { formatMinorMoneyTr, formatMoneyInputLive, parseMajorMoneyInput } from '@/features/catalog';
import {
  FINANCE_ENTRY_TYPE_LABELS_TR,
  FINANCE_PAYMENT_METHOD_LABELS_TR,
  type CashRegisterSummary,
  type FinanceEntryRecord,
  type FinanceEntryType,
  type FinancePaymentMethod,
} from '@/features/finance/domain/entities';
import { useFinanceRepositories } from '@/features/finance/ui/finance-provider';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

const DEFAULT_CATEGORIES: Record<FinanceEntryType, readonly string[]> = {
  expense: ['Kira', 'Fatura', 'Maaş', 'Malzeme', 'Diğer'],
  income: ['Ek Gelir', 'Kira Geliri', 'Komisyon', 'Diğer'],
};

export function FinanceScreen() {
  const router = useRouter();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const user = useAuthSession((s) => s.user);
  const { financeRepository } = useFinanceRepositories();

  const [entries, setEntries] = useState<FinanceEntryRecord[]>([]);
  const [cashSummary, setCashSummary] = useState<CashRegisterSummary | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [entryType, setEntryType] = useState<FinanceEntryType>('expense');
  const [category, setCategory] = useState('Kira');
  const [amountInput, setAmountInput] = useState('');
  const [method, setMethod] = useState<FinancePaymentMethod>('cash');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(() => {
    if (!activeOrganizationId) {
      return;
    }
    const report = financeRepository.getReportsSnapshot(activeOrganizationId, 'monthly');
    setCashSummary(report.cashRegister);
    setEntries(financeRepository.listEntries(activeOrganizationId, 50));
  }, [activeOrganizationId, financeRepository]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const handleSaveEntry = () => {
    if (!activeOrganizationId) {
      return;
    }
    try {
      setSubmitting(true);
      const amountMinor = parseMajorMoneyInput(amountInput);
      if (amountMinor <= 0) {
        Alert.alert('Hata', 'Tutar sıfırdan büyük olmalıdır.');
        return;
      }
      financeRepository.recordEntry({
        organizationId: activeOrganizationId,
        entryType,
        category,
        amountMinor,
        method,
        note: note.trim() || null,
        createdBy: user?.id ?? null,
      });
      setAmountInput('');
      setNote('');
      setShowForm(false);
      loadData();
    } catch (err) {
      Alert.alert('Hata', err instanceof Error ? err.message : 'Kayıt eklenemedi.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!activeOrganizationId) {
    return (
      <Screen>
        <EmptyState
          title="Aktif işletme yok"
          description="Finans ve kasa hareketlerini görmek için bir işletme seçin."
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView className="flex-1" contentContainerStyle={{ padding: 16, gap: 16 }}>
        <View className="flex-row items-center justify-between">
          <View className="flex-1 pr-3">
            <Text variant="display">Finans ve Kasa</Text>
            <Text variant="caption" className="mt-0.5 text-content-muted">
              Gelir, gider ve nakit kasa akışı
            </Text>
          </View>
          <Button
            label={showForm ? 'Kapat' : 'Gelir / Gider Ekle'}
            variant={showForm ? 'secondary' : 'primary'}
            onPress={() => setShowForm((v) => !v)}
          />
        </View>

        <View className="rounded-xl border border-border bg-surface-raised p-4">
          <Text variant="caption" className="text-content-muted">
            Net Nakit Kasa Bakiyesi
          </Text>
          <Text variant="display" mono className="mt-1">
            {formatMinorMoneyTr(cashSummary?.netCashBalanceMinor ?? 0)}
          </Text>
          <View className="mt-3 flex-row flex-wrap gap-3 border-t border-border pt-3">
            <View className="min-w-[45%] flex-1">
              <Text variant="caption" className="text-content-muted">
                Nakit Satışlar
              </Text>
              <Text variant="body" className="font-semibold text-success">
                +{formatMinorMoneyTr(cashSummary?.cashSalesMinor ?? 0)}
              </Text>
            </View>
            <View className="min-w-[45%] flex-1">
              <Text variant="caption" className="text-content-muted">
                Nakit Tahsilat & Gelir
              </Text>
              <Text variant="body" className="font-semibold text-success">
                +
                {formatMinorMoneyTr(
                  (cashSummary?.cashCollectionsMinor ?? 0) +
                    (cashSummary?.cashOtherIncomeMinor ?? 0),
                )}
              </Text>
            </View>
            <View className="min-w-[45%] flex-1">
              <Text variant="caption" className="text-content-muted">
                Nakit Giderler
              </Text>
              <Text variant="body" className="font-semibold text-danger">
                -{formatMinorMoneyTr(cashSummary?.cashExpensesMinor ?? 0)}
              </Text>
            </View>
            <View className="min-w-[45%] flex-1">
              <Text variant="caption" className="text-content-muted">
                Tedarikçi Nakit Ödemeleri
              </Text>
              <Text variant="body" className="font-semibold text-danger">
                -{formatMinorMoneyTr(cashSummary?.cashSupplierPaymentsMinor ?? 0)}
              </Text>
            </View>
          </View>
        </View>

        {showForm ? (
          <View className="gap-3 rounded-xl border border-border bg-surface-raised p-4">
            <Text variant="heading">Yeni Kasa / Finans Kaydı</Text>
            <View className="flex-row gap-2">
              {(['expense', 'income'] as const).map((t) => {
                const active = entryType === t;
                return (
                  <Pressable
                    key={t}
                    onPress={() => {
                      setEntryType(t);
                      setCategory(DEFAULT_CATEGORIES[t][0] ?? 'Diğer');
                    }}
                    className={`flex-1 items-center rounded-lg border py-2.5 ${
                      active ? 'border-primary bg-primary/10' : 'border-border bg-surface'
                    }`}
                  >
                    <Text
                      variant="body"
                      className={active ? 'font-semibold text-primary' : 'text-content-muted'}
                    >
                      {FINANCE_ENTRY_TYPE_LABELS_TR[t]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View className="flex-row flex-wrap gap-2">
              {DEFAULT_CATEGORIES[entryType].map((cat) => {
                const active = category === cat;
                return (
                  <Pressable
                    key={cat}
                    onPress={() => setCategory(cat)}
                    className={`rounded-full border px-3 py-1.5 ${
                      active ? 'border-primary bg-primary/10' : 'border-border bg-surface'
                    }`}
                  >
                    <Text
                      variant="caption"
                      className={active ? 'font-semibold text-primary' : 'text-content-muted'}
                    >
                      {cat}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextField
              label="Kategori"
              value={category}
              onChangeText={setCategory}
              placeholder="Örn. Kira"
            />
            <TextField
              label="Tutar (TL)"
              value={amountInput}
              onChangeText={(text) => setAmountInput(formatMoneyInputLive(text))}
              keyboardType="decimal-pad"
              placeholder="Örn. 1.250,00"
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
              label="Açıklama (Opsiyonel)"
              value={note}
              onChangeText={setNote}
              placeholder="Örn. Elektrik faturası"
            />

            <Button
              label={submitting ? 'Kaydediliyor...' : 'Kaydet'}
              onPress={handleSaveEntry}
              disabled={submitting}
            />
          </View>
        ) : null}

        <View className="flex-row gap-2">
          <View className="flex-1">
            <Button
              label="Müşteriler (Veresiye)"
              variant="secondary"
              onPress={() => router.push('/customers')}
            />
          </View>
          <View className="flex-1">
            <Button
              label="Raporlara Git"
              variant="secondary"
              onPress={() => router.push('/(tabs)/reports')}
            />
          </View>
        </View>

        <View className="gap-2">
          <Text variant="heading">Son Finans Hareketleri</Text>
          {entries.length === 0 ? (
            <EmptyState
              title="Henüz gelir/gider kaydı yok"
              description="Kira, fatura veya ek gelir kayıtlarınızı buradan ekleyebilirsiniz."
            />
          ) : (
            entries.map((entry) => {
              const isIncome = entry.entryType === 'income';
              return (
                <View
                  key={entry.id}
                  className="flex-row items-center justify-between rounded-xl border border-border bg-surface-raised p-3.5"
                >
                  <View className="flex-1 pr-3">
                    <Text variant="body" className="font-semibold">
                      {entry.category}
                    </Text>
                    <Text variant="caption" className="text-content-muted">
                      {FINANCE_PAYMENT_METHOD_LABELS_TR[entry.method]} •{' '}
                      {new Date(entry.occurredAt).toLocaleDateString('tr-TR')}
                    </Text>
                    {entry.note ? (
                      <Text variant="caption" className="mt-0.5 text-content-muted">
                        {entry.note}
                      </Text>
                    ) : null}
                  </View>
                  <Text
                    variant="body"
                    mono
                    className={`font-semibold ${isIncome ? 'text-success' : 'text-danger'}`}
                  >
                    {isIncome ? '+' : '-'}
                    {formatMinorMoneyTr(entry.amountMinor)}
                  </Text>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}
