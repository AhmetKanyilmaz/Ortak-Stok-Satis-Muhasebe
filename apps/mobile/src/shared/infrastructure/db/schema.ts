import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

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

export const STOCK_MOVEMENT_TYPES = [
  'stock_in',
  'stock_out',
  'adjustment',
  'count',
  'sale',
  'sale_return',
] as const;
export type StockMovementTypeRow = (typeof STOCK_MOVEMENT_TYPES)[number];

export const SALE_STATUSES = ['completed', 'partially_returned', 'returned'] as const;
export type SaleStatusRow = (typeof SALE_STATUSES)[number];

export const SALE_PAYMENT_METHODS = ['cash', 'card', 'credit', 'mixed'] as const;
export type SalePaymentMethodRow = (typeof SALE_PAYMENT_METHODS)[number];

export const PAYMENT_ROW_METHODS = ['cash', 'card', 'credit'] as const;
export type PaymentRowMethod = (typeof PAYMENT_ROW_METHODS)[number];

export const PURCHASE_ORDER_STATUSES = [
  'draft',
  'ordered',
  'partially_received',
  'received',
  'cancelled',
] as const;
export type PurchaseOrderStatusRow = (typeof PURCHASE_ORDER_STATUSES)[number];

export const SUPPLIER_PAYMENT_METHODS = [
  'cash',
  'bank_transfer',
  'card',
  'other',
] as const;
export type SupplierPaymentMethodRow = (typeof SUPPLIER_PAYMENT_METHODS)[number];

export const FINANCE_ENTRY_TYPES = ['income', 'expense'] as const;
export type FinanceEntryTypeRow = (typeof FINANCE_ENTRY_TYPES)[number];

export const FINANCE_PAYMENT_METHODS = ['cash', 'card', 'bank_transfer'] as const;
export type FinancePaymentMethodRow = (typeof FINANCE_PAYMENT_METHODS)[number];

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
    check(
      'products_vat_rate_chk',
      sql`${table.vatRatePercent} >= 0 AND ${table.vatRatePercent} <= 100`,
    ),
    check(
      'products_unit_chk',
      sql`${table.unit} IN ('piece', 'kg', 'g', 'liter', 'ml', 'pack', 'box', 'meter')`,
    ),
    check('products_min_stock_chk', sql`${table.minStockMilli} >= 0`),
  ],
);

export const inventoryBalances = sqliteTable(
  'inventory_balances',
  {
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    currentStockMilli: integer('current_stock_milli').notNull().default(0),
    avgCostMinor: integer('avg_cost_minor').notNull().default(0),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.productId] }),
    check('inventory_balances_avg_cost_chk', sql`${table.avgCostMinor} >= 0`),
  ],
);

export const stockMovements = sqliteTable(
  'stock_movements',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    movementType: text('movement_type', { enum: STOCK_MOVEMENT_TYPES }).notNull(),
    quantityDeltaMilli: integer('quantity_delta_milli').notNull(),
    unitCostMinor: integer('unit_cost_minor').notNull().default(0),
    referenceType: text('reference_type'),
    referenceId: text('reference_id'),
    note: text('note'),
    createdBy: text('created_by'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_stock_movements_org_product_created').on(
      table.organizationId,
      table.productId,
      table.createdAt,
    ),
    index('idx_stock_movements_org_created').on(table.organizationId, table.createdAt),
    check(
      'stock_movements_type_chk',
      sql`${table.movementType} IN ('stock_in', 'stock_out', 'adjustment', 'count', 'sale', 'sale_return')`,
    ),
    check('stock_movements_unit_cost_chk', sql`${table.unitCostMinor} >= 0`),
  ],
);

export const customers = sqliteTable(
  'customers',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    phone: text('phone'),
    note: text('note'),
    isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_customers_org_name').on(table.organizationId, table.name),
    index('idx_customers_org_archived').on(table.organizationId, table.isArchived),
  ],
);

export const sales = sqliteTable(
  'sales',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    customerId: text('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    saleNumber: text('sale_number').notNull(),
    status: text('status', { enum: SALE_STATUSES }).notNull().default('completed'),
    subtotalMinor: integer('subtotal_minor').notNull(),
    discountMinor: integer('discount_minor').notNull().default(0),
    totalMinor: integer('total_minor').notNull(),
    paymentMethod: text('payment_method', { enum: SALE_PAYMENT_METHODS }).notNull(),
    paidMinor: integer('paid_minor').notNull().default(0),
    changeMinor: integer('change_minor').notNull().default(0),
    customerName: text('customer_name'),
    note: text('note'),
    createdBy: text('created_by'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_sales_org_sale_number_uniq').on(table.organizationId, table.saleNumber),
    index('idx_sales_org_created').on(table.organizationId, table.createdAt),
    index('idx_sales_org_customer').on(table.organizationId, table.customerId),
    check(
      'sales_status_chk',
      sql`${table.status} IN ('completed', 'partially_returned', 'returned')`,
    ),
    check(
      'sales_payment_method_chk',
      sql`${table.paymentMethod} IN ('cash', 'card', 'credit', 'mixed')`,
    ),
    check('sales_subtotal_chk', sql`${table.subtotalMinor} >= 0`),
    check('sales_discount_chk', sql`${table.discountMinor} >= 0`),
    check('sales_total_chk', sql`${table.totalMinor} >= 0`),
    check('sales_paid_chk', sql`${table.paidMinor} >= 0`),
    check('sales_change_chk', sql`${table.changeMinor} >= 0`),
  ],
);

export const saleItems = sqliteTable(
  'sale_items',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    saleId: text('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    productNameSnapshot: text('product_name_snapshot').notNull(),
    quantityMilli: integer('quantity_milli').notNull(),
    returnedQuantityMilli: integer('returned_quantity_milli').notNull().default(0),
    unitPriceMinor: integer('unit_price_minor').notNull(),
    unitCostSnapshotMinor: integer('unit_cost_snapshot_minor').notNull().default(0),
    discountMinor: integer('discount_minor').notNull().default(0),
    lineTotalMinor: integer('line_total_minor').notNull(),
    vatRatePercent: integer('vat_rate_percent').notNull().default(20),
  },
  (table) => [
    index('idx_sale_items_org_sale').on(table.organizationId, table.saleId),
    check('sale_items_qty_chk', sql`${table.quantityMilli} > 0`),
    check('sale_items_returned_qty_chk', sql`${table.returnedQuantityMilli} >= 0`),
    check('sale_items_unit_price_chk', sql`${table.unitPriceMinor} >= 0`),
    check('sale_items_unit_cost_chk', sql`${table.unitCostSnapshotMinor} >= 0`),
    check('sale_items_discount_chk', sql`${table.discountMinor} >= 0`),
    check('sale_items_line_total_chk', sql`${table.lineTotalMinor} >= 0`),
    check(
      'sale_items_vat_rate_chk',
      sql`${table.vatRatePercent} >= 0 AND ${table.vatRatePercent} <= 100`,
    ),
  ],
);

export const salePayments = sqliteTable(
  'sale_payments',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    saleId: text('sale_id')
      .notNull()
      .references(() => sales.id, { onDelete: 'cascade' }),
    method: text('method', { enum: PAYMENT_ROW_METHODS }).notNull(),
    amountMinor: integer('amount_minor').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_sale_payments_org_sale').on(table.organizationId, table.saleId),
    check('sale_payments_method_chk', sql`${table.method} IN ('cash', 'card', 'credit')`),
    check('sale_payments_amount_chk', sql`${table.amountMinor} > 0`),
  ],
);

export const suppliers = sqliteTable(
  'suppliers',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    contactName: text('contact_name'),
    phone: text('phone'),
    email: text('email'),
    taxNumber: text('tax_number'),
    address: text('address'),
    note: text('note'),
    isArchived: integer('is_archived', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_suppliers_org_archived_name').on(
      table.organizationId,
      table.isArchived,
      table.name,
    ),
  ],
);

export const productSuppliers = sqliteTable(
  'product_suppliers',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    supplierId: text('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    supplierSku: text('supplier_sku'),
    lastPurchasePriceMinor: integer('last_purchase_price_minor').notNull().default(0),
    leadTimeDays: integer('lead_time_days'),
    isPreferred: integer('is_preferred', { mode: 'boolean' }).notNull().default(false),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_product_suppliers_org_prod_sup_uniq').on(
      table.organizationId,
      table.productId,
      table.supplierId,
    ),
    index('idx_product_suppliers_org_supplier').on(table.organizationId, table.supplierId),
    check('product_suppliers_price_chk', sql`${table.lastPurchasePriceMinor} >= 0`),
  ],
);

export const purchaseOrders = sqliteTable(
  'purchase_orders',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    supplierId: text('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    orderNumber: text('order_number').notNull(),
    status: text('status', { enum: PURCHASE_ORDER_STATUSES }).notNull().default('ordered'),
    totalMinor: integer('total_minor').notNull().default(0),
    note: text('note'),
    orderedAt: integer('ordered_at'),
    receivedAt: integer('received_at'),
    createdBy: text('created_by'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('idx_purchase_orders_org_number_uniq').on(
      table.organizationId,
      table.orderNumber,
    ),
    index('idx_purchase_orders_org_status_created').on(
      table.organizationId,
      table.status,
      table.createdAt,
    ),
    index('idx_purchase_orders_org_supplier').on(
      table.organizationId,
      table.supplierId,
      table.createdAt,
    ),
    check(
      'purchase_orders_status_chk',
      sql`${table.status} IN ('draft', 'ordered', 'partially_received', 'received', 'cancelled')`,
    ),
    check('purchase_orders_total_chk', sql`${table.totalMinor} >= 0`),
  ],
);

export const purchaseOrderItems = sqliteTable(
  'purchase_order_items',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    purchaseOrderId: text('purchase_order_id')
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'restrict' }),
    orderedQuantityMilli: integer('ordered_quantity_milli').notNull(),
    receivedQuantityMilli: integer('received_quantity_milli').notNull().default(0),
    unitCostMinor: integer('unit_cost_minor').notNull().default(0),
    lineTotalMinor: integer('line_total_minor').notNull().default(0),
  },
  (table) => [
    index('idx_purchase_order_items_org_po').on(table.organizationId, table.purchaseOrderId),
    check('po_items_ordered_qty_chk', sql`${table.orderedQuantityMilli} > 0`),
    check('po_items_received_qty_chk', sql`${table.receivedQuantityMilli} >= 0`),
    check('po_items_unit_cost_chk', sql`${table.unitCostMinor} >= 0`),
    check('po_items_line_total_chk', sql`${table.lineTotalMinor} >= 0`),
  ],
);

export const purchasePriceHistory = sqliteTable(
  'purchase_price_history',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    productId: text('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    supplierId: text('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    purchaseOrderId: text('purchase_order_id').references(() => purchaseOrders.id, {
      onDelete: 'set null',
    }),
    unitCostMinor: integer('unit_cost_minor').notNull(),
    quantityMilli: integer('quantity_milli').notNull(),
    recordedAt: integer('recorded_at').notNull(),
  },
  (table) => [
    index('idx_purchase_price_history_org_prod').on(
      table.organizationId,
      table.productId,
      table.recordedAt,
    ),
    check('price_history_unit_cost_chk', sql`${table.unitCostMinor} >= 0`),
    check('price_history_qty_chk', sql`${table.quantityMilli} > 0`),
  ],
);

export const supplierPayments = sqliteTable(
  'supplier_payments',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    supplierId: text('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'restrict' }),
    purchaseOrderId: text('purchase_order_id').references(() => purchaseOrders.id, {
      onDelete: 'set null',
    }),
    amountMinor: integer('amount_minor').notNull(),
    method: text('method', { enum: SUPPLIER_PAYMENT_METHODS }).notNull(),
    note: text('note'),
    paidAt: integer('paid_at').notNull(),
    createdBy: text('created_by'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_supplier_payments_org_supplier').on(
      table.organizationId,
      table.supplierId,
      table.paidAt,
    ),
    check('supplier_payments_amount_chk', sql`${table.amountMinor} > 0`),
    check(
      'supplier_payments_method_chk',
      sql`${table.method} IN ('cash', 'bank_transfer', 'card', 'other')`,
    ),
  ],
);

export const customerCollections = sqliteTable(
  'customer_collections',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    customerId: text('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'restrict' }),
    saleId: text('sale_id').references(() => sales.id, { onDelete: 'set null' }),
    amountMinor: integer('amount_minor').notNull(),
    method: text('method', { enum: FINANCE_PAYMENT_METHODS }).notNull(),
    note: text('note'),
    collectedAt: integer('collected_at').notNull(),
    createdBy: text('created_by'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_customer_collections_org_customer').on(
      table.organizationId,
      table.customerId,
      table.collectedAt,
    ),
    check('customer_collections_amount_chk', sql`${table.amountMinor} > 0`),
    check(
      'customer_collections_method_chk',
      sql`${table.method} IN ('cash', 'card', 'bank_transfer')`,
    ),
  ],
);

export const financeEntries = sqliteTable(
  'finance_entries',
  {
    id: text('id').primaryKey(),
    organizationId: text('organization_id')
      .notNull()
      .references(() => organizations.id, { onDelete: 'cascade' }),
    entryType: text('entry_type', { enum: FINANCE_ENTRY_TYPES }).notNull(),
    category: text('category').notNull(),
    amountMinor: integer('amount_minor').notNull(),
    method: text('method', { enum: FINANCE_PAYMENT_METHODS }).notNull(),
    note: text('note'),
    occurredAt: integer('occurred_at').notNull(),
    createdBy: text('created_by'),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    index('idx_finance_entries_org_occurred').on(table.organizationId, table.occurredAt),
    index('idx_finance_entries_org_type').on(table.organizationId, table.entryType, table.occurredAt),
    check('finance_entries_type_chk', sql`${table.entryType} IN ('income', 'expense')`),
    check('finance_entries_amount_chk', sql`${table.amountMinor} > 0`),
    check(
      'finance_entries_method_chk',
      sql`${table.method} IN ('cash', 'card', 'bank_transfer')`,
    ),
  ],
);
