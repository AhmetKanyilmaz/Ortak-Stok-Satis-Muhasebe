import { useRouter } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { View } from 'react-native';

import {
  type CreateBusinessFormValues,
  createBusinessSchema,
} from '@/features/auth/domain/validation';
import { createZodResolver } from '@/shared/lib/zod-resolver';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

import { useAuthSession } from './auth-provider';

export function CreateBusinessScreen() {
  const router = useRouter();
  const user = useAuthSession((s) => s.user);
  const memberships = useAuthSession((s) => s.memberships);
  const createBusiness = useAuthSession((s) => s.createBusiness);
  const signOut = useAuthSession((s) => s.signOut);
  const isSubmitting = useAuthSession((s) => s.isSubmitting);
  const errorMessage = useAuthSession((s) => s.errorMessage);
  const clearMessages = useAuthSession((s) => s.clearMessages);

  const hasExistingBusiness = memberships.length > 0;

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateBusinessFormValues>({
    resolver: createZodResolver(createBusinessSchema),
    defaultValues: {
      name: '',
      taxOffice: '',
      taxNumber: '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    const ok = await createBusiness({
      name: values.name,
      taxOffice: values.taxOffice.trim() ? values.taxOffice.trim() : null,
      taxNumber: values.taxNumber.trim() ? values.taxNumber.trim() : null,
    });
    if (ok) {
      router.replace('/(tabs)');
    }
  });

  return (
    <Screen
      title="İşletmenizi Oluşturun"
      subtitle={
        user?.fullName
          ? `Hoş geldiniz ${user.fullName}, devam etmek için işletmenizi oluşturun`
          : user?.email
            ? `${user.email} hesabı için işletme tanımlayın`
            : 'Satış ve stok takibine başlamak için işletme bilgilerinizi girin'
      }>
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
        <Controller
          control={control}
          name="name"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="İşletme Adı"
              placeholder="Örn. Bereket Market"
              autoCapitalize="words"
              editable={!isSubmitting}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              errorMessage={errors.name?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="taxOffice"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="Vergi Dairesi (İsteğe bağlı)"
              placeholder="Örn. Kadıköy Vergi Dairesi"
              autoCapitalize="words"
              editable={!isSubmitting}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              errorMessage={errors.taxOffice?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="taxNumber"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="Vergi No / T.C. Kimlik No (İsteğe bağlı)"
              placeholder="10 veya 11 haneli numara"
              keyboardType="number-pad"
              maxLength={11}
              editable={!isSubmitting}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              helperText="Şirketler için 10 haneli VKN, şahıs işletmeleri için 11 haneli TCKN."
              errorMessage={errors.taxNumber?.message}
            />
          )}
        />

        <View className="mb-4 rounded-sm border border-border bg-surface p-3">
          <Text variant="caption" muted>
            Varsayılan bölge ve para birimi
          </Text>
          <Text variant="label" className="mt-1">
            TRY (₺) · Europe/Istanbul
          </Text>
        </View>

        <Button
          label="İşletmeyi Oluştur ve Başla"
          onPress={() => {
            void onSubmit();
          }}
          loading={isSubmitting}
          variant="primary"
        />
      </View>

      <View className="mt-6 gap-3">
        {hasExistingBusiness ? (
          <Button
            label="Mevcut İşletmeye Dön"
            variant="secondary"
            disabled={isSubmitting}
            onPress={() => {
              clearMessages();
              router.replace('/(tabs)/more');
            }}
          />
        ) : null}

        <Button
          label="Oturumu Kapat"
          variant="ghost"
          disabled={isSubmitting}
          onPress={() => {
            void signOut();
          }}
        />
      </View>
    </Screen>
  );
}
