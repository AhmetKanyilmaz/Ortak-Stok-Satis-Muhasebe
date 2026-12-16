import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Controller, useForm } from 'react-hook-form';
import { Image, View } from 'react-native';

import {
  type SignInFormValues,
  signInSchema,
} from '@/features/auth/domain/validation';
import { createZodResolver } from '@/shared/lib/zod-resolver';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

import { useAuthSession } from './auth-provider';

WebBrowser.maybeCompleteAuthSession();

const ORTAK_LOGO = require('../../../../assets/images/ortak-logo.png') as number;

export function SignInScreen() {
  const router = useRouter();
  const signIn = useAuthSession((s) => s.signIn);
  const signInWithGoogle = useAuthSession((s) => s.signInWithGoogle);
  const isSubmitting = useAuthSession((s) => s.isSubmitting);
  const errorMessage = useAuthSession((s) => s.errorMessage);
  const infoMessage = useAuthSession((s) => s.infoMessage);
  const clearMessages = useAuthSession((s) => s.clearMessages);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<SignInFormValues>({
    resolver: createZodResolver(signInSchema),
    defaultValues: {
      email: '',
      password: '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    await signIn(values);
  });

  return (
    <Screen title="Ortak" subtitle="İşletme hesabınıza giriş yapın">
      <View className="mb-4 items-center">
        <Image
          source={ORTAK_LOGO}
          accessibilityLabel="Ortak logosu"
          className="h-24 w-24 rounded-xl"
          resizeMode="contain"
        />
      </View>
      {infoMessage ? (
        <View className="mb-4 rounded-md border border-info bg-surface-raised p-3">
          <Text variant="label" className="text-info">
            {infoMessage}
          </Text>
        </View>
      ) : null}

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
          name="email"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="E-posta"
              placeholder="ornek@isletme.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              editable={!isSubmitting}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              errorMessage={errors.email?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="password"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="Şifre"
              placeholder="En az 6 karakter"
              secureTextEntry
              autoCapitalize="none"
              autoComplete="password"
              editable={!isSubmitting}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              errorMessage={errors.password?.message}
            />
          )}
        />

        <View className="mt-2">
          <Button
            label="Giriş Yap"
            onPress={() => {
              void onSubmit();
            }}
            loading={isSubmitting}
            variant="primary"
          />
        </View>

        <View className="my-4 flex-row items-center gap-3">
          <View className="h-[1px] flex-1 bg-border" />
          <Text variant="caption" muted>
            veya
          </Text>
          <View className="h-[1px] flex-1 bg-border" />
        </View>

        <Button
          label="Google ile Devam Et"
          accessibilityLabel="Google ile Devam Et"
          onPress={() => {
            void signInWithGoogle();
          }}
          disabled={isSubmitting}
          loading={isSubmitting}
          variant="secondary"
        />
      </View>

      <View className="mt-6">
        <Text variant="body" muted className="mb-2 text-center">
          Henüz hesabınız yok mu?
        </Text>
        <Button
          label="Yeni Hesap Oluştur"
          variant="secondary"
          disabled={isSubmitting}
          onPress={() => {
            clearMessages();
            router.push('/(auth)/sign-up');
          }}
        />
      </View>
    </Screen>
  );
}
