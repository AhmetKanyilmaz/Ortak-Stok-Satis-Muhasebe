import React, { useCallback, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';

import { useAuthSession } from '@/features/auth';
import { formatMinorMoneyTr } from '@/features/catalog';
import { type CustomerWithBalance } from '@/features/finance/domain/entities';
import { useFinanceRepositories } from '@/features/finance/ui/finance-provider';
import { addMinor } from '@/shared/domain/money';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

export function CustomersScreen() {
  const router = useRouter();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const { customerRepository } = useFinanceRepositories();

  const [customers, setCustomers] = useState<CustomerWithBalance[]>([]);
  const [search, setSearch] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');

  const loadCustomers = useCallback(() => {
    if (!activeOrganizationId) {
      return;
    }
    setCustomers(
      customerRepository.listCustomersWithBalances(activeOrganizationId, {
        search,
      }),
    );
  }, [activeOrganizationId, customerRepository, search]);

  useFocusEffect(
    useCallback(() => {
      loadCustomers();
    }, [loadCustomers]),
  );

  const totalReceivablesMinor = customers.reduce(
    (acc, item) => addMinor(acc, Math.max(0, item.balanceMinor)),
    0,
  );

  const handleCreateCustomer = () => {
    if (!activeOrganizationId) {
      return;
    }
    try {
      customerRepository.saveCustomer({
        organizationId: activeOrganizationId,
        name,
        phone,
        note,
      });
      setName('');
      setPhone('');
      setNote('');
      setShowAddForm(false);
      loadCustomers();
    } catch (err) {
      Alert.alert('Hata', err instanceof Error ? err.message : 'Müşteri kaydedilemedi.');
    }
  };

  if (!activeOrganizationId) {
    return (
      <Screen>
        <EmptyState
          title="Aktif işletme yok"
          description="Müşterileri görmek için bir işletme seçin."
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <View className="gap-4 pt-2">
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1">
            <Text variant="heading">Müşteriler ve Veresiye</Text>
            <Text variant="caption" mono className="mt-1 text-content-muted">
              Toplam Alacak: {formatMinorMoneyTr(totalReceivablesMinor)}
            </Text>
          </View>
          <View className="shrink-0">
            <Button
              label={showAddForm ? 'Vazgeç' : 'Yeni Müşteri'}
              variant={showAddForm ? 'secondary' : 'primary'}
              onPress={() => setShowAddForm((v) => !v)}
            />
          </View>
        </View>

        {showAddForm ? (
          <View className="gap-3 rounded-xl border border-border bg-surface-raised p-4">
            <Text variant="heading">Yeni Müşteri Kartı</Text>
            <TextField
              label="Ad Soyad / Ünvan"
              value={name}
              onChangeText={setName}
              placeholder="Örn. Ahmet Yılmaz"
            />
            <TextField
              label="Telefon (Opsiyonel)"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="Örn. 0532 000 00 00"
            />
            <TextField
              label="Not (Opsiyonel)"
              value={note}
              onChangeText={setNote}
              placeholder="Veresiye limiti veya adres notu"
            />
            <Button label="Müşteriyi Kaydet" onPress={handleCreateCustomer} />
          </View>
        ) : null}

        <TextField
          label="Müşteri Ara"
          value={search}
          onChangeText={setSearch}
          placeholder="İsim veya telefon ile ara..."
        />

        {customers.length === 0 ? (
          <EmptyState
            title="Müşteri bulunamadı"
            description="Veresiye satış ve tahsilat takibi için müşteri kartı ekleyin."
          />
        ) : (
          <View className="gap-2.5">
            {customers.map((item) => (
              <Pressable
                key={item.customer.id}
                onPress={() => router.push(`/customers/${item.customer.id}`)}
                className="flex-row items-center justify-between rounded-xl border border-border bg-surface-raised p-3.5"
              >
                <View className="flex-1 pr-3">
                  <Text variant="body" className="font-semibold">
                    {item.customer.name}
                  </Text>
                  <Text variant="caption" className="text-content-muted">
                    {item.customer.phone ?? 'Telefon yok'}
                  </Text>
                  {item.lastCreditItemsPreview ? (
                    <Text variant="caption" muted numberOfLines={1} className="mt-1">
                      {item.lastCreditItemsPreview}
                    </Text>
                  ) : null}
                </View>
                <View className="items-end">
                  <Text
                    variant="body"
                    mono
                    className={`font-semibold ${
                      item.balanceMinor > 0 ? 'text-warning' : 'text-success'
                    }`}
                  >
                    {formatMinorMoneyTr(item.balanceMinor)}
                  </Text>
                  <Text variant="caption" className="text-content-muted">
                    {item.balanceMinor > 0 ? 'Alacak' : 'Bakiye Yok'}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </Screen>
  );
}
