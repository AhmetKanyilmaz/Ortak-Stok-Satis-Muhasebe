import { z } from 'zod';

export const signInSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'E-posta adresi zorunludur.')
    .email('Geçerli bir e-posta adresi girin.'),
  password: z
    .string()
    .min(6, 'Şifre en az 6 karakter olmalıdır.')
    .max(128, 'Şifre en fazla 128 karakter olabilir.'),
});

export type SignInFormValues = z.infer<typeof signInSchema>;

export const signUpSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Ad soyad en az 2 karakter olmalıdır.')
      .max(80, 'Ad soyad en fazla 80 karakter olabilir.'),
    email: z
      .string()
      .trim()
      .min(1, 'E-posta adresi zorunludur.')
      .email('Geçerli bir e-posta adresi girin.'),
    password: z
      .string()
      .min(6, 'Şifre en az 6 karakter olmalıdır.')
      .max(128, 'Şifre en fazla 128 karakter olabilir.'),
    confirmPassword: z.string().min(1, 'Şifre tekrarı zorunludur.'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Şifreler birbiriyle eşleşmiyor.',
  });

export type SignUpFormValues = z.infer<typeof signUpSchema>;

export const createBusinessSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'İşletme adı en az 2 karakter olmalıdır.')
    .max(120, 'İşletme adı en fazla 120 karakter olabilir.'),
  taxOffice: z
    .string()
    .trim()
    .max(120, 'Vergi dairesi en fazla 120 karakter olabilir.'),
  taxNumber: z
    .string()
    .trim()
    .refine((val) => val.length === 0 || /^[0-9]{10,11}$/.test(val), {
      message: 'Vergi / T.C. Kimlik numarası 10 veya 11 haneli rakam olmalıdır.',
    }),
});

export type CreateBusinessFormValues = z.infer<typeof createBusinessSchema>;
