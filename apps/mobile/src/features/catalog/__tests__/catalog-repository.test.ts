import {
  DrizzleCategoryRepository,
  DrizzleProductRepository,
} from '@/features/catalog';
import { DrizzleSyncOutboxRepository } from '@/features/sync';
import { createUuidV7 } from '@/shared/domain/ids';
import { createInMemoryTestDatabase } from '@/shared/infrastructure/db/__tests__/node-sqlite-test-adapter';
import { runStartupMigrations } from '@/shared/infrastructure/db/migration-runner';
import { organizations } from '@/shared/infrastructure/db/schema';

describe('Catalog SQLite Repositories, Index Lookup & Atomic Outbox (FT-03)', () => {
  it('applies incremental migration (0000->0001), performs CRUD, index-backed barcode lookup, and enqueues outbox atomically', async () => {
    const handle = createInMemoryTestDatabase();
    try {
      const migrationResult = await runStartupMigrations({
        sqlite: handle.sqlite,
        db: handle.db,
      });
      expect(migrationResult.status).toBe('ready');

      const orgId = createUuidV7(1_765_000_000_000);
      handle.db
        .insert(organizations)
        .values({
          id: orgId,
          name: 'Bereket Market',
          taxOffice: null,
          taxNumber: null,
          currency: 'TRY',
          timezone: 'Europe/Istanbul',
          createdAt: 1_765_000_000_000,
          updatedAt: 1_765_000_000_000,
        })
        .run();

      let clock = 1_765_000_001_000;
      const categoryRepo = new DrizzleCategoryRepository(handle.db, () => (clock += 100));
      const productRepo = new DrizzleProductRepository(handle.db, () => (clock += 100));
      const outboxRepo = new DrizzleSyncOutboxRepository(handle.db);

      const dairyCategory = categoryRepo.create({
        organizationId: orgId,
        name: 'Süt Ürünleri',
      });
      expect(dairyCategory.name).toBe('Süt Ürünleri');

      // Create product with 12-digit UPC-A (canonicalized to 0012345678905)
      const milk = productRepo.create({
        organizationId: orgId,
        categoryId: dairyCategory.id,
        name: 'Tam Yağlı Süt 1L',
        barcode: '012345678905',
        sku: 'SUT-001',
        purchasePriceMinor: 2500,
        salePriceMinor: 3450,
        vatRatePercent: 1,
        unit: 'liter',
        minStockMilli: 5000,
      });

      expect(milk.barcode).toBe('0012345678905');
      expect(milk.salePriceMinor).toBe(3450);

      // Duplicate active barcode in same org must fail via partial unique index
      expect(() =>
        productRepo.create({
          organizationId: orgId,
          categoryId: null,
          name: 'Kopya Süt',
          barcode: '0012345678905',
          sku: null,
          purchasePriceMinor: 1000,
          salePriceMinor: 1500,
          vatRatePercent: 1,
          unit: 'piece',
          minStockMilli: 0,
        }),
      ).toThrow();

      // Offline lookup works with both 12-digit UPC-A and 13-digit EAN-13
      expect(productRepo.findByBarcode(orgId, '012345678905')?.id).toBe(milk.id);
      expect(productRepo.findByBarcode(orgId, '0012345678905')?.id).toBe(milk.id);

      // Verify EXPLAIN QUERY PLAN uses an index for barcode lookup (no full table scan)
      const planRows = handle.sqlite.getAllSync<{ detail: string }>(
        `EXPLAIN QUERY PLAN SELECT id FROM products WHERE organization_id = '${orgId}' AND barcode = '0012345678905' AND is_archived = 0;`,
      );
      const planText = planRows.map((r) => r.detail).join(' | ');
      expect(planText.toUpperCase()).toContain('USING');
      expect(planText.toUpperCase()).toContain('INDEX');

      // Search by name / SKU / category
      expect(productRepo.list(orgId, { query: 'SUT-001' }).map((p) => p.id)).toEqual([milk.id]);
      expect(productRepo.list(orgId, { categoryId: dairyCategory.id }).length).toBe(1);

      // Update price
      const updatedMilk = productRepo.update({
        id: milk.id,
        organizationId: orgId,
        categoryId: dairyCategory.id,
        name: 'Tam Yağlı Süt 1L',
        barcode: '0012345678905',
        sku: 'SUT-001',
        purchasePriceMinor: 2700,
        salePriceMinor: 3990,
        vatRatePercent: 1,
        unit: 'liter',
        minStockMilli: 6000,
      });
      expect(updatedMilk.salePriceMinor).toBe(3990);

      // Archive product -> hidden from active list & barcode scan, visible in archived filter
      productRepo.setArchived(orgId, milk.id, true);
      expect(productRepo.findByBarcode(orgId, '0012345678905')).toBeNull();
      expect(productRepo.list(orgId, { onlyArchived: true }).map((p) => p.id)).toEqual([milk.id]);

      // Unarchive
      productRepo.setArchived(orgId, milk.id, false);
      expect(productRepo.findByBarcode(orgId, '0012345678905')?.id).toBe(milk.id);

      // Verify all mutations enqueued sync_outbox rows atomically
      const outboxRows = outboxRepo.listReadyForOrganization(orgId, clock + 10_000, 50);
      expect(outboxRows.map((r) => r.operationType)).toEqual([
        'category.upsert',
        'product.upsert',
        'product.upsert',
        'product.archive',
        'product.archive',
      ]);
    } finally {
      handle.close();
    }
  });
});
