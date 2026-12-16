export {
  type BarcodeInputSource,
  BarcodeScanDebouncer,
  BarcodeValidationError,
  computeGtinCheckDigit,
  isValidGtinCheckDigit,
  normalizeBarcode,
  type NormalizedBarcode,
  resolveScannedBarcodeOutcome,
  type ScannedBarcodeOutcome,
  SUPPORTED_BARCODE_SYMBOLOGIES,
  type SupportedBarcodeSymbology,
} from './domain/barcode';
export {
  type Category,
  type Product,
  PRODUCT_UNIT_LABELS_TR,
  PRODUCT_UNIT_SHORT_TR,
  PRODUCT_UNITS,
  type ProductUnit,
  VAT_RATES,
  type VatRatePercent,
  isValidVatRatePercent,
} from './domain/entities';
export {
  formatMinorMoneyInput,
  formatMinorMoneyTr,
  formatMoneyInputLive,
  parseMajorMoneyInput,
} from './domain/money-input';
export {
  type CategoryRepository,
  type CreateCategoryInput,
  type ProductRepository,
  type ProductSearchFilter,
  type UpdateCategoryInput,
  type UpsertProductInput,
} from './domain/ports';
export {
  type CategoryFormValues,
  categoryFormSchema,
  type ProductFormValues,
  productFormSchema,
} from './domain/validation';
export { DrizzleCategoryRepository } from './infrastructure/drizzle-category-repository';
export { DrizzleProductRepository } from './infrastructure/drizzle-product-repository';
export { BarcodeScannerView } from './ui/barcode-scanner-view';
export {
  CatalogProvider,
  type CatalogRepositories,
  useCatalogRepositories,
} from './ui/catalog-provider';
export { ProductFormScreen } from './ui/product-form-screen';
export { ProductScanScreen } from './ui/product-scan-screen';
export { ProductsListScreen } from './ui/products-list-screen';
