import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const MEMBER_ROLES = ['owner', 'manager', 'cashier'] as const;
export type MemberRoleRow = (typeof MEMBER_ROLES)[number];

export const MEMBER_STATUSES = ['active', 'invited', 'suspended'] as const;
export type MemberStatusRow = (typeof MEMBER_STATUSES)[number];

export const OUTBOX_STATUSES = [
  'pending',
  'processing',
  'synced',
  'failed',
  'dead_letter',
] as const;
export type OutboxStatusRow = (typeof OUTBOX_STATUSES)[number];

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
export type ProductUnitRow = (typeof PRODUCT_UNITS)[number];

export const VAT_RATES = [0, 1, 10, 20] as const;
export type VatRatePercent = (typeof VAT_RATES)[number];

export const organizations = sqliteTable(
  'organizations',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    taxOffice: text('tax_office'),
    taxNumber: text('tax_number'),
    currency: text('currency').notNull().default('TRY'),
    timezone: text('timezone').notNull().default('Europe/Istanbul'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    check('organizations_currency_chk', sql`length(${table.currency}) = 3`),
  ],
);

export const organizationMembers = sqliteTable(
  'organization_members',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
    role: text('role', { enum: MEMBER_ROLES }).notNull(),
    status: text('status', { enum: MEMBER_STATUSES }).notNull().default('active'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_org_members_org_user_uniq').on(table.organizationId, table.userId),
    index('idx_org_members_user_status').on(table.userId, table.status),
    check(
      'organization_members_role_chk',
      sql`${table.role} IN ('owner', 'manager', 'cashier')`,
    ),
    check(
      'organization_members_status_chk',
      sql`${table.status} IN ('active', 'invited', 'suspended')`,
    ),
  ],
);

export const localSessionContext = sqliteTable(
  'local_session_context',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    userEmail: text('user_email'),
    activeOrganizationId: text('active_organization_id').references(() => organizations.id, {
      onDelete: 'set null',
    }),
    activeRole: text('active_role', { enum: MEMBER_ROLES }),
    deviceId: text('device_id').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    check('local_session_singleton_chk', sql`${table.id} = 'current'`),
    check(
      'local_session_role_chk',
      sql`${table.activeRole} IS NULL OR ${table.activeRole} IN ('owner', 'manager', 'cashier')`,
    ),
  ],
);

export const syncOutbox = sqliteTable(
  'sync_outbox',
  {
    id: text('id').primaryKey(),
    operationId: text('operation_id').notNull(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    aggregateType: text('aggregate_type').notNull(),
    aggregateId: text('aggregate_id').notNull(),
    operationType: text('operation_type').notNull(),
    payloadJson: text('payload_json').notNull(),
    status: text('status', { enum: OUTBOX_STATUSES }).notNull().default('pending'),
    retryCount: integer('retry_count').notNull().default(0),
    nextRetryAt: integer('next_retry_at'),
    lastError: text('last_error'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_sync_outbox_operation_id_uniq').on(table.operationId),
    index('idx_sync_outbox_org_status_next_retry').on(
      table.organizationId,
      table.status,
      table.nextRetryAt,
      table.createdAt,
    ),
    index('idx_sync_outbox_org_aggregate_fifo').on(
      table.organizationId,
      table.aggregateType,
      table.aggregateId,
      table.createdAt,
    ),
    check(
      'sync_outbox_status_chk',
      sql`${table.status} IN ('pending', 'processing', 'synced', 'failed', 'dead_letter')`,
    ),
    check('sync_outbox_retry_count_chk', sql`${table.retryCount} >= 0`),
  ],
);

export const categories = sqliteTable(
  'categories',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_categories_org_archived_sort').on(
      table.organizationId,
      table.isArchived,
      table.sortOrder,
      table.name,
    ),
  ],
);

export const products = sqliteTable(
  'products',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    categoryId: text('category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    barcode: text('barcode'),
    sku: text('sku'),
    purchasePriceMinor: integer('purchase_price_minor').notNull().default(0),
    salePriceMinor: integer('sale_price_minor').notNull().default(0),
    vatRatePercent: integer('vat_rate_percent').notNull().default(20),
    unit: text('unit', { enum: PRODUCT_UNITS }).notNull().default('piece'),
    minStockMilli: integer('min_stock_milli').notNull().default(0),
    imageUri: text('image_uri'),
    isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_products_org_barcode_active_uniq')
      .on(table.organizationId, table.barcode)
      .where(sql`${table.barcode} IS NOT NULL AND ${table.isArchived} = 0`),
    uniqueIndex('idx_products_org_sku_active_uniq')
      .on(table.organizationId, table.sku)
      .where(sql`${table.sku} IS NOT NULL AND ${table.isArchived} = 0`),
    index('idx_products_org_barcode').on(table.organizationId, table.barcode),
    index('idx_products_org_name').on(table.organizationId, table.name),
    index('idx_products_org_archived_name').on(
      table.organizationId,
      table.isArchived,
      table.name,
    ),
    index('idx_products_org_category').on(table.organizationId, table.categoryId),
    check('products_purchase_price_chk', sql`${table.purchasePriceMinor} >= 0`),
    check('products_sale_price_chk', sql`${table.salePriceMinor} >= 0`),
    check('products_vat_rate_chk', sql`${table.vatRatePercent} IN (0, 1, 10, 20)`),
    check(
      'products_unit_chk',
      sql`${table.unit} IN ('piece', 'kg', 'g', 'liter', 'ml', 'pack', 'box', 'meter')`,
    ),
    check('products_min_stock_chk', sql`${table.minStockMilli} >= 0`),
  ],
);
