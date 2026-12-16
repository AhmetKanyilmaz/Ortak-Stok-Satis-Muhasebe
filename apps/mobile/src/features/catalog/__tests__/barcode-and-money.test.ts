import {
  BarcodeScanDebouncer,
  BarcodeValidationError,
  formatMinorMoneyInput,
  formatMinorMoneyTr,
  formatMoneyInputLive,
  normalizeBarcode,
  parseMajorMoneyInput,
  type Product,
  productFormSchema,
  resolveScannedBarcodeOutcome,
} from '@/features/catalog';
import { DrizzleProductRepository } from '@/features/catalog/infrastructure/drizzle-product-repository';
import { DrizzleInventoryRepository } from '@/features/inventory/infrastructure/drizzle-inventory-repository';
import { createInMemoryTestDatabase } from '@/shared/infrastructure/db/__tests__/node-sqlite-test-adapter';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';
import { organizations } from '@/shared/infrastructure/db/schema';

const SAMPLE_PRODUCT: Product = {
  id: 'prod-1',
  organizationId: 'org-1',
  categoryId: null,
  name: 'Tam Yağlı Süt 1L',
  barcode: '0012345678905',
  sku: 'SUT-001',
  purchasePriceMinor: 2500,
  salePriceMinor: 3450,
  vatRatePercent: 1,
  unit: 'liter',
  minStockMilli: 5000,
  imageUri: null,
  isArchived: false,
  createdAt: 1_765_000_000_000,
  updatedAt: 1_765_000_000_000,
  currency: 'TRY',
};

describe('Barcode Normalization, Debounce & Money Input (FT-03)', () => {
  it('normalizes EAN-13, EAN-8, UPC-A (canonicalized with leading zero), and Code 128 while preserving leading zeros', () => {
    expect(normalizeBarcode(' 8690000000012 ', 'ean13')).toEqual({
      canonical: '8690000000012',
      symbology: 'ean13',
    });

    expect(normalizeBarcode('12345670', 'ean8')).toEqual({
      canonical: '12345670',
      symbology: 'ean8',
    });

    // UPC-A 12 digits -> canonical 13-digit EAN-13 with leading '0'
    expect(normalizeBarcode('012345678905', 'upc_a')).toEqual({
      canonical: '0012345678905',
      symbology: 'upc_a',
    });
    expect(normalizeBarcode('012345678905', 'manual').canonical).toBe('0012345678905');

    expect(normalizeBarcode('INT-BOX-009', 'code128')).toEqual({
      canonical: 'INT-BOX-009',
      symbology: 'code128',
    });
  });

  it('rejects GTIN barcodes with invalid check digits or invalid format', () => {
    expect(() => normalizeBarcode('8690000000019', 'ean13')).toThrow(BarcodeValidationError);
    expect(() => normalizeBarcode('12345671', 'ean8')).toThrow(BarcodeValidationError);
    expect(() => normalizeBarcode('012345678906', 'upc_a')).toThrow(BarcodeValidationError);
    expect(() => normalizeBarcode('   ', 'manual')).toThrow(BarcodeValidationError);
  });

  it('suppresses duplicate rapid scans within cooldown window and while processing', () => {
    let clock = 10_000;
    const debouncer = new BarcodeScanDebouncer(900, () => clock);

    expect(debouncer.shouldAccept('8690000000012')).toBe(true);
    clock += 300;
    expect(debouncer.shouldAccept('8690000000012')).toBe(false);

    // Different barcode is accepted immediately
    expect(debouncer.shouldAccept('12345670')).toBe(true);

    // Same barcode after cooldown expires is accepted again
    clock += 950;
    expect(debouncer.shouldAccept('8690000000012')).toBe(true);

    // Locked while processing previous scan
    debouncer.setProcessing(true);
    clock += 2000;
    expect(debouncer.shouldAccept('12345670')).toBe(false);
    debouncer.setProcessing(false);
    expect(debouncer.shouldAccept('12345670')).toBe(true);
  });

  it('routes found vs unknown barcodes deterministically', () => {
    expect(resolveScannedBarcodeOutcome(SAMPLE_PRODUCT, '0012345678905')).toEqual({
      kind: 'found',
      product: SAMPLE_PRODUCT,
    });

    expect(resolveScannedBarcodeOutcome(null, '8690000000012')).toEqual({
      kind: 'unknown',
      barcode: '8690000000012',
    });
  });

  it('parses and formats Turkish money inputs into exact integer kuruş without floats', () => {
    expect(parseMajorMoneyInput('12,50')).toBe(1250);
    expect(parseMajorMoneyInput('1.234,56')).toBe(123456);
    expect(parseMajorMoneyInput('19.99')).toBe(1999);
    expect(parseMajorMoneyInput('45')).toBe(4500);
    expect(parseMajorMoneyInput('0,1')).toBe(10);

    expect(formatMinorMoneyTr(123450)).toBe('1.234,50 ₺');
    expect(formatMinorMoneyInput(3450)).toBe('34,50');
    expect(formatMinorMoneyInput(2700050)).toBe('27.000,50');
    expect(formatMoneyInputLive('27000')).toBe('27.000');
    expect(formatMoneyInputLive('27000,50')).toBe('27.000,50');
    expect(parseMajorMoneyInput('27.000')).toBe(2700000);
    expect(parseMajorMoneyInput('27.000,50')).toBe(2700050);
    expect(() => parseMajorMoneyInput('12,345')).toThrow();
  });

  it('validates custom VAT rates (0..100 integer) and initial stock input', () => {
    const base = {
      name: 'Özel KDV Ürün',
      barcode: '',
      sku: '',
      categoryId: null,
      purchasePrice: '100,00',
      salePrice: '150,00',
      vatRatePercent: 18,
      unit: 'piece' as const,
      minStock: '2',
      initialStock: '10,500',
    };
    expect(productFormSchema.safeParse(base).success).toBe(true);
    expect(productFormSchema.safeParse({ ...base, vatRatePercent: 0 }).success).toBe(true);
    expect(productFormSchema.safeParse({ ...base, vatRatePercent: 100 }).success).toBe(true);
    expect(productFormSchema.safeParse({ ...base, vatRatePercent: -1 }).success).toBe(false);
    expect(productFormSchema.safeParse({ ...base, vatRatePercent: 101 }).success).toBe(false);
    expect(productFormSchema.safeParse({ ...base, vatRatePercent: 18.5 }).success).toBe(false);
    expect(productFormSchema.safeParse({ ...base, initialStock: '-5' }).success).toBe(false);
  });

  it('persists custom VAT (e.g. 18%) and records initial stock_in movement on creation', async () => {
    const { sqlite, db } = createInMemoryTestDatabase();
    const res = await runStartupMigrations({ sqlite, db });
    expect(res.status).toBe('ready');

    const nowMs = 1_765_000_000_000;
    const orgId = '01950000-0000-7000-8000-000000000901';
    db.insert(organizations)
      .values({
        id: orgId,
        name: 'Test İşletme',
        taxOffice: null,
        taxNumber: null,
        currency: 'TRY',
        timezone: 'Europe/Istanbul',
        createdAt: nowMs,
        updatedAt: nowMs,
      })
      .run();

    const productRepo = new DrizzleProductRepository(db, () => nowMs);
    const inventoryRepo = new DrizzleInventoryRepository(db, () => nowMs);

    const created = productRepo.create({
      organizationId: orgId,
      categoryId: null,
      name: 'Özel KDV Kalem',
      barcode: null,
      sku: null,
      purchasePriceMinor: 2700000,
      salePriceMinor: 3200000,
      vatRatePercent: 18,
      unit: 'piece',
      minStockMilli: 2000,
    });
    expect(created.vatRatePercent).toBe(18);

    inventoryRepo.recordMovement({
      kind: 'stock_in',
      organizationId: orgId,
      productId: created.id,
      quantityMilli: 5000,
      unitCostMinor: created.purchasePriceMinor,
      note: 'Başlangıç stoğu',
    });

    const balance = inventoryRepo.getBalance(orgId, created.id);
    expect(balance?.currentStockMilli).toBe(5000);
    expect(balance?.avgCostMinor).toBe(2700000);
  });
});
