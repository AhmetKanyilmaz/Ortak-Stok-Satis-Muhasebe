import { z } from 'zod';

import { parseQuantity } from '@/shared/domain/quantity';

import { normalizeBarcode } from './barcode';
import { PRODUCT_UNITS } from './entities';
import { parseMajorMoneyInput } from './money-input';

export const categoryFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Kategori adı zorunludur.')
    .max(120, 'Kategori adı en fazla 120 karakter olabilir.'),
});

export type CategoryFormValues = z.infer<typeof categoryFormSchema>;

export const productFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Ürün adı zorunludur.')
    .max(180, 'Ürün adı en fazla 180 karakter olabilir.'),
  barcode: z
    .string()
    .trim()
    .superRefine((val, ctx) => {
      if (!val) {
        return;
      }
      try {
        normalizeBarcode(val, 'manual');
      } catch (error) {
        ctx.addIssue({
          code: 'custom',
          message: error instanceof Error ? error.message : 'Geçersiz barkod.',
        });
      }
    }),
  sku: z.string().trim().max(64, 'Stok kodu (SKU) en fazla 64 karakter olabilir.'),
  categoryId: z.string().nullable(),
  purchasePrice: z
    .string()
    .trim()
    .superRefine((val, ctx) => {
      if (!val) {
        return;
      }
      try {
        parseMajorMoneyInput(val);
      } catch (error) {
        ctx.addIssue({
          code: 'custom',
          message: error instanceof Error ? error.message : 'Geçersiz alış fiyatı.',
        });
      }
    }),
  salePrice: z
    .string()
    .trim()
    .min(1, 'Satış fiyatı zorunludur.')
    .superRefine((val, ctx) => {
      try {
        parseMajorMoneyInput(val);
      } catch (error) {
        ctx.addIssue({
          code: 'custom',
          message: error instanceof Error ? error.message : 'Geçersiz satış fiyatı.',
        });
      }
    }),
  vatRatePercent: z
    .number()
    .int('KDV oranı tam sayı olmalıdır.')
    .min(0, 'KDV oranı en az %0 olabilir.')
    .max(100, 'KDV oranı en fazla %100 olabilir.'),
  unit: z.enum(PRODUCT_UNITS),
  minStock: z
    .string()
    .trim()
    .superRefine((val, ctx) => {
      if (!val) {
        return;
      }
      try {
        const milli = parseQuantity(val);
        if (milli < 0) {
          ctx.addIssue({
            code: 'custom',
            message: 'Minimum stok negatif olamaz.',
          });
        }
      } catch {
        ctx.addIssue({
          code: 'custom',
          message: 'Geçersiz miktar (en fazla 3 ondalık basamak, örn. 5 veya 0,750).',
        });
      }
    }),
  initialStock: z
    .string()
    .trim()
    .superRefine((val, ctx) => {
      if (!val) {
        return;
      }
      try {
        const milli = parseQuantity(val);
        if (milli < 0) {
          ctx.addIssue({
            code: 'custom',
            message: 'Başlangıç stoğu negatif olamaz.',
          });
        }
      } catch {
        ctx.addIssue({
          code: 'custom',
          message: 'Geçersiz miktar (en fazla 3 ondalık basamak, örn. 10 veya 2,500).',
        });
      }
    }),
});

export type ProductFormValues = z.infer<typeof productFormSchema>;
