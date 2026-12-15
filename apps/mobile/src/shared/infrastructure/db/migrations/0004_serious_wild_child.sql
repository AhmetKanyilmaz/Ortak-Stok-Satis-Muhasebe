CREATE TABLE `customer_collections` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`sale_id` text,
	`amount_minor` integer NOT NULL,
	`method` text NOT NULL,
	`note` text,
	`collected_at` integer NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "customer_collections_amount_chk" CHECK("customer_collections"."amount_minor" > 0),
	CONSTRAINT "customer_collections_method_chk" CHECK("customer_collections"."method" IN ('cash', 'card', 'bank_transfer'))
);
--> statement-breakpoint
CREATE INDEX `idx_customer_collections_org_customer` ON `customer_collections` (`organization_id`,`customer_id`,`collected_at`);--> statement-breakpoint
CREATE TABLE `customers` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`phone` text,
	`note` text,
	`is_archived` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_customers_org_name` ON `customers` (`organization_id`,`name`);--> statement-breakpoint
CREATE INDEX `idx_customers_org_archived` ON `customers` (`organization_id`,`is_archived`);--> statement-breakpoint
CREATE TABLE `finance_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`entry_type` text NOT NULL,
	`category` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`method` text NOT NULL,
	`note` text,
	`occurred_at` integer NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "finance_entries_type_chk" CHECK("finance_entries"."entry_type" IN ('income', 'expense')),
	CONSTRAINT "finance_entries_amount_chk" CHECK("finance_entries"."amount_minor" > 0),
	CONSTRAINT "finance_entries_method_chk" CHECK("finance_entries"."method" IN ('cash', 'card', 'bank_transfer'))
);
--> statement-breakpoint
CREATE INDEX `idx_finance_entries_org_occurred` ON `finance_entries` (`organization_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `idx_finance_entries_org_type` ON `finance_entries` (`organization_id`,`entry_type`,`occurred_at`);--> statement-breakpoint
ALTER TABLE `sales` ADD `customer_id` text REFERENCES customers(id);--> statement-breakpoint
CREATE INDEX `idx_sales_org_customer` ON `sales` (`organization_id`,`customer_id`);