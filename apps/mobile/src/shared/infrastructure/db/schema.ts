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
