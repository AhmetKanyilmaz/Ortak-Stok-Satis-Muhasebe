import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { useAuthSession } from '@/features/auth';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

import { useSupplierRepositories } from './supplier-provider';

export function SupplierFormScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ supplierId?: string }>();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const { supplierRepo } = useSupplierRepositories();

  const existing = useMemo(() => {
    if (!activeOrganizationId || !params.supplierId) {
      return null;
    }
    return supplierRepo.findSupplierById(activeOrganizationId, params.supplierId);
  }, [activeOrganizationId, params.supplierId, supplierRepo]);

  const [name, setName] = useState(existing?.name ?? '');
  const [contactName, setContactName] = useState(existing?.contactName ?? '');
  const [phone, setPhone] = useState(existing?.phone ?? '');
  const [email, setEmail] = useState(existing?.email ?? '');
  const [taxNumber, setTaxNumber] = useState(existing?.taxNumber ?? '');
  const [address, setAddress] = useState(existing?.address ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = () => {
    if (!activeOrganizationId) {
      return;
    }
    if (!name.trim()) {
      setErrorMessage('Tedarikçi adı zorunludur.');
      return;
    }
    if (taxNumber.trim() && !/^[0-9]{10,11}$/.test(taxNumber.trim())) {
      setErrorMessage('Vergi / T.C. Kimlik numarası 10 veya 11 haneli rakam olmalıdır.');
      return;
    }

    setIsSaving(true);
    setErrorMessage(null);
    try {
      const payload = {
        organizationId: activeOrganizationId,
        name: name.trim(),
        contactName: contactName.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        taxNumber: taxNumber.trim() || null,
        address: address.trim() || null,
        note: note.trim() || null,
      };
      if (existing) {
        supplierRepo.updateSupplier({ ...payload, id: existing.id });
      } else {
        supplierRepo.createSupplier(payload);
      }
      router.replace('/suppliers');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Tedarikçi kaydedilemedi.');
      setIsSaving(false);
    }
  };

  return (
    <Screen
      title={existing ? 'Tedarikçiyi Düzenle' : 'Yeni Tedarikçi'}
      subtitle="İletişim ve cari bilgileri">
      {errorMessage ? (
        <View
          accessibilityRole="alert"
          className="mb-4 rounded-md border border-danger bg-surface-raised p-3">
          <Text variant="label" className="text-danger">
            {errorMessage}
          </Text>
        </View>
      ) : null}

      <View className="rounded-md border border-border bg-surface-raised p-4">
        <TextField
          label="Tedarikçi Ünvanı"
          placeholder="Örn. Anadolu Gıda Toptan"
          value={name}
          onChangeText={setName}
        />
        <TextField
          label="Yetkili Kişi (İsteğe bağlı)"
          placeholder="Örn. Hasan Kaya"
          value={contactName}
          onChangeText={setContactName}
        />
        <TextField
          label="Telefon (İsteğe bağlı)"
          placeholder="05XX XXX XX XX"
          keyboardType="phone-pad"
          value={phone}
          onChangeText={setPhone}
        />
        <TextField
          label="E-posta (İsteğe bağlı)"
          placeholder="satis@tedarikci.com"
          keyboardType="email-address"
          autoCapitalize="none"
          value={email}
          onChangeText={setEmail}
        />
        <TextField
          label="Vergi No / TCKN (İsteğe bağlı)"
          placeholder="10 veya 11 hane"
          keyboardType="number-pad"
          maxLength={11}
          value={taxNumber}
          onChangeText={setTaxNumber}
        />
        <TextField
          label="Adres (İsteğe bağlı)"
          placeholder="Şehir / ilçe / adres"
          value={address}
          onChangeText={setAddress}
        />
        <TextField
          label="Not (İsteğe bağlı)"
          placeholder="Ödeme vadesi vb."
          value={note}
          onChangeText={setNote}
        />

        <Button
          label={existing ? 'Değişiklikleri Kaydet' : 'Tedarikçiyi Kaydet'}
          variant="primary"
          loading={isSaving}
          onPress={handleSave}
        />
      </View>

      <View className="mt-4">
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
