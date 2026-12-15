CREATE TABLE `local_session_context` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`user_email` text,
	`active_organization_id` text,
	`active_role` text,
	`device_id` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`active_organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "local_session_singleton_chk" CHECK("local_session_context"."id" = 'current'),
	CONSTRAINT "local_session_role_chk" CHECK("local_session_context"."active_role" IS NULL OR "local_session_context"."active_role" IN ('owner', 'manager', 'cashier'))
);
--> statement-breakpoint
CREATE TABLE `organization_members` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "organization_members_role_chk" CHECK("organization_members"."role" IN ('owner', 'manager', 'cashier')),
	CONSTRAINT "organization_members_status_chk" CHECK("organization_members"."status" IN ('active', 'invited', 'suspended'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_org_members_org_user_uniq` ON `organization_members` (`organization_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `idx_org_members_user_status` ON `organization_members` (`user_id`,`status`);--> statement-breakpoint
CREATE TABLE `organizations` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`tax_office` text,
	`tax_number` text,
	`currency` text DEFAULT 'TRY' NOT NULL,
	`timezone` text DEFAULT 'Europe/Istanbul' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "organizations_currency_chk" CHECK(length("organizations"."currency") = 3)
);
--> statement-breakpoint
CREATE TABLE `sync_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`operation_id` text NOT NULL,
	`organization_id` text NOT NULL,
	`aggregate_type` text NOT NULL,
	`aggregate_id` text NOT NULL,
	`operation_type` text NOT NULL,
	`payload_json` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`retry_count` integer DEFAULT 0 NOT NULL,
	`next_retry_at` integer,
	`last_error` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "sync_outbox_status_chk" CHECK("sync_outbox"."status" IN ('pending', 'processing', 'synced', 'failed', 'dead_letter')),
	CONSTRAINT "sync_outbox_retry_count_chk" CHECK("sync_outbox"."retry_count" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_sync_outbox_operation_id_uniq` ON `sync_outbox` (`operation_id`);--> statement-breakpoint
CREATE INDEX `idx_sync_outbox_org_status_next_retry` ON `sync_outbox` (`organization_id`,`status`,`next_retry_at`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_sync_outbox_org_aggregate_fifo` ON `sync_outbox` (`organization_id`,`aggregate_type`,`aggregate_id`,`created_at`);