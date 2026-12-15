import { useFocusEffect, useRouter } from 'expo-router';
import { ClipboardList, Plus } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { useAuthSession } from '@/features/auth';
import { formatMinorMoneyTr } from '@/features/catalog';
import {
  type Supplier,
  type SupplierDebtSummary,
} from '@/features/suppliers/domain/entities';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';

import { useSupplierRepositories } from './supplier-provider';

export function SuppliersListScreen() {
  const router = useRouter();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const { supplierRepo } = useSupplierRepositories();

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [debts, setDebts] = useState<Record<string, SupplierDebtSummary>>({});

  useFocusEffect(
    useCallback(() => {
      if (!activeOrganizationId) {
        setSuppliers([]);
        setDebts({});
        return;
      }
      setSuppliers(supplierRepo.listSuppliers(activeOrganizationId, false));
      setDebts(supplierRepo.listDebtSummariesForOrganization(activeOrganizationId));
    }, [activeOrganizationId, supplierRepo]),
  );

  return (
    <Screen title="Tedarikçiler" subtitle="Cari borç, sipariş ve mal kabul" scroll={false}>
      <View className="mb-3 flex-row gap-2">
        <View className="flex-1">
          <Button
            label="Siparişler"
            variant="secondary"
            icon={<ClipboardList size={18} color="#146CDC" />}
            onPress={() => {
              router.push('/suppliers/orders');
            }}
          />
        </View>
        <View className="flex-1">
          <Button
            label="Yeni Tedarikçi"
            variant="primary"
            icon={<Plus size={18} color="#FFFFFF" />}
            onPress={() => {
              router.push('/suppliers/form');
            }}
          />
        </View>
      </View>

      {suppliers.length === 0 ? (
        <View className="flex-1 justify-center">
          <EmptyState
            title="Henüz tedarikçi eklenmedi"
            description="Yeni Tedarikçi butonuyla tedarikçi kartı oluşturup sipariş ve borç takibine başlayabilirsiniz."
          />
        </View>
      ) : (
        <ScrollView className="flex-1" contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
          {suppliers.map((sup) => {
            const debtMinor = debts[sup.id]?.remainingDebtMinor ?? 0;
            return (
              <Pressable
                key={sup.id}
                accessibilityRole="button"
                onPress={() => {
                  router.push({
                    pathname: '/suppliers/[supplierId]',
                    params: { supplierId: sup.id },
                  });
                }}
                className="min-h-[64px] rounded-md border border-border bg-surface-raised p-4 active:opacity-80">
                <View className="flex-row items-start justify-between gap-2">
                  <View className="flex-1">
                    <Text variant="heading">{sup.name}</Text>
                    <Text variant="caption" muted className="mt-1">
                      {[sup.contactName, sup.phone].filter(Boolean).join(' · ') ||
                        'İletişim bilgisi yok'}
                    </Text>
                  </View>
                  <View className="items-end">
                    <Text variant="caption" muted>
                      Kalan Borç
                    </Text>
                    <Text
                      variant="heading"
                      className={debtMinor > 0 ? 'text-danger' : 'text-success'}>
                      {formatMinorMoneyTr(debtMinor)}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      <View className="py-2">
        <Button
          label="Geri Dön"
          variant="ghost"
          onPress={() => {
            router.back();
          }}
        />
      </View>
    </Screen>
  );
}
