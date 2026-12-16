import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Controller, useForm } from 'react-hook-form';
import { Image, View } from 'react-native';

import {
  type SignUpFormValues,
  signUpSchema,
} from '@/features/auth/domain/validation';
import { createZodResolver } from '@/shared/lib/zod-resolver';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

import { useAuthSession } from './auth-provider';

WebBrowser.maybeCompleteAuthSession();

const ORTAK_LOGO = require('../../../../assets/images/ortak-logo.png') as number;

export function SignUpScreen() {
  const router = useRouter();
  const signUp = useAuthSession((s) => s.signUp);
  const signInWithGoogle = useAuthSession((s) => s.signInWithGoogle);
  const isSubmitting = useAuthSession((s) => s.isSubmitting);
  const errorMessage = useAuthSession((s) => s.errorMessage);
  const clearMessages = useAuthSession((s) => s.clearMessages);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<SignUpFormValues>({
    resolver: createZodResolver(signUpSchema),
    defaultValues: {
      fullName: '',
      email: '',
      password: '',
      confirmPassword: '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    const outcome = await signUp({
      fullName: values.fullName,
      email: values.email,
      password: values.password,
    });
    if (outcome?.kind === 'confirmation_required') {
      router.replace('/(auth)/sign-in');
    }
  });

  return (
    <Screen title="Ortak — Kayıt Ol" subtitle="Yeni işletme hesabı oluşturun">
      <View className="mb-4 items-center">
        <Image
          source={ORTAK_LOGO}
          accessibilityLabel="Ortak logosu"
          className="h-20 w-20 rounded-xl"
          resizeMode="contain"
        />
      </View>
      {errorMessage ? (
        <View
          accessibilityRole="alert"
          className="mb-4 rounded-md border border-danger bg-surface-raised p-3">
          <Text variant="label" className="text-danger">
            {errorMessage}
          </Text>
        </View>
      ) : null}

      <View className="mb-4">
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
        <View className="mt-4 flex-row items-center gap-3">
          <View className="h-[1px] flex-1 bg-border" />
          <Text variant="caption" muted>
            veya
          </Text>
          <View className="h-[1px] flex-1 bg-border" />
        </View>
      </View>

      <View className="rounded-md border border-border bg-surface-raised p-4">
        <Controller
          control={control}
          name="fullName"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="Ad Soyad"
              placeholder="Örn. Ahmet Yılmaz"
              autoCapitalize="words"
              autoComplete="name"
              editable={!isSubmitting}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              errorMessage={errors.fullName?.message}
            />
          )}
        />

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
              editable={!isSubmitting}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              errorMessage={errors.password?.message}
            />
          )}
        />

        <Controller
          control={control}
          name="confirmPassword"
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              label="Şifre Tekrar"
              placeholder="Şifrenizi tekrar girin"
              secureTextEntry
              autoCapitalize="none"
              editable={!isSubmitting}
              value={value}
              onBlur={onBlur}
              onChangeText={onChange}
              errorMessage={errors.confirmPassword?.message}
            />
          )}
        />

        <View className="mt-2">
          <Button
            label="Hesap Oluştur"
            onPress={() => {
              void onSubmit();
            }}
            loading={isSubmitting}
            variant="primary"
          />
        </View>
      </View>

      <View className="mt-6">
        <Text variant="body" muted className="mb-2 text-center">
          Zaten hesabınız var mı?
        </Text>
        <Button
          label="Giriş Ekranına Dön"
          variant="secondary"
          disabled={isSubmitting}
          onPress={() => {
            clearMessages();
            router.replace('/(auth)/sign-in');
          }}
        />
      </View>
    </Screen>
  );
}
