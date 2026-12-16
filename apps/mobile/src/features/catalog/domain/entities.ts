import { type CurrencyCode, type MinorUnits } from '@/shared/domain/money';
import { type MilliQuantity } from '@/shared/domain/quantity';

export const PRODUCT_UNITS = [
  'piece',
  'kg',
  'g',
  'liter',
  'ml',
  'pack',
  'box',
  'meter',
] as const;

export type ProductUnit = (typeof PRODUCT_UNITS)[number];

export const PRODUCT_UNIT_LABELS_TR: Record<ProductUnit, string> = {
  piece: 'Adet',
  kg: 'Kilogram (kg)',
  g: 'Gram (g)',
  liter: 'Litre (L)',
  ml: 'Mililitre (ml)',
  pack: 'Paket',
  box: 'Koli / Kutu',
  meter: 'Metre (m)',
};

export const PRODUCT_UNIT_SHORT_TR: Record<ProductUnit, string> = {
  piece: 'adet',
  kg: 'kg',
  g: 'g',
  liter: 'L',
  ml: 'ml',
  pack: 'paket',
  box: 'koli',
  meter: 'm',
};

export const VAT_RATES = [0, 1, 10, 20] as const;

export type VatRatePercent = number;

export function isValidVatRatePercent(rate: number): boolean {
  return Number.isInteger(rate) && rate >= 0 && rate <= 100;
}

export interface Category {
  readonly id: string;
  readonly organizationId: string;
  readonly name: string;
  readonly sortOrder: number;
  readonly isArchived: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface Product {
  readonly id: string;
  readonly organizationId: string;
  readonly categoryId: string | null;
  readonly name: string;
  readonly barcode: string | null;
  readonly sku: string | null;
  readonly purchasePriceMinor: MinorUnits;
  readonly salePriceMinor: MinorUnits;
  readonly vatRatePercent: VatRatePercent;
  readonly unit: ProductUnit;
  readonly minStockMilli: MilliQuantity;
  readonly imageUri: string | null;
  readonly isArchived: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly currency: CurrencyCode;
}
