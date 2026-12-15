import { type MinorUnits } from '@/shared/domain/money';
import { type MilliQuantity } from '@/shared/domain/quantity';

import { type Category, type Product, type ProductUnit, type VatRatePercent } from './entities';

export interface CreateCategoryInput {
  readonly id?: string;
  readonly organizationId: string;
  readonly name: string;
  readonly sortOrder?: number;
}

export interface UpdateCategoryInput {
  readonly organizationId: string;
  readonly id: string;
  readonly name: string;
  readonly sortOrder?: number;
}

export interface CategoryRepository {
  listForOrganization(organizationId: string, includeArchived?: boolean): Category[];
  create(input: CreateCategoryInput): Category;
  update(input: UpdateCategoryInput): Category;
  setArchived(organizationId: string, categoryId: string, isArchived: boolean): Category;
}

export interface UpsertProductInput {
  readonly id?: string;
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
  readonly imageUri?: string | null;
}

export interface ProductSearchFilter {
  readonly query?: string;
  readonly categoryId?: string | null;
  readonly includeArchived?: boolean;
  readonly onlyArchived?: boolean;
  readonly limit?: number;
}

export interface ProductRepository {
  list(organizationId: string, filter?: ProductSearchFilter): Product[];
  findById(organizationId: string, productId: string): Product | null;
  findByBarcode(organizationId: string, rawOrNormalizedBarcode: string): Product | null;
  create(input: UpsertProductInput): Product;
  update(input: UpsertProductInput & { readonly id: string }): Product;
  setArchived(organizationId: string, productId: string, isArchived: boolean): Product;
}
