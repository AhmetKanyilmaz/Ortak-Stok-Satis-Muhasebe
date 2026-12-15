CREATE TABLE `inventory_balances` (
	`organization_id` text NOT NULL,
	`product_id` text NOT NULL,
	`current_stock_milli` integer DEFAULT 0 NOT NULL,
	`avg_cost_minor` integer DEFAULT 0 NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`organization_id`, `product_id`),
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "inventory_balances_avg_cost_chk" CHECK("inventory_balances"."avg_cost_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE `sale_items` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`sale_id` text NOT NULL,
	`product_id` text NOT NULL,
	`product_name_snapshot` text NOT NULL,
	`quantity_milli` integer NOT NULL,
	`returned_quantity_milli` integer DEFAULT 0 NOT NULL,
	`unit_price_minor` integer NOT NULL,
	`unit_cost_snapshot_minor` integer DEFAULT 0 NOT NULL,
	`discount_minor` integer DEFAULT 0 NOT NULL,
	`line_total_minor` integer NOT NULL,
	`vat_rate_percent` integer DEFAULT 20 NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "sale_items_qty_chk" CHECK("sale_items"."quantity_milli" > 0),
	CONSTRAINT "sale_items_returned_qty_chk" CHECK("sale_items"."returned_quantity_milli" >= 0),
	CONSTRAINT "sale_items_unit_price_chk" CHECK("sale_items"."unit_price_minor" >= 0),
	CONSTRAINT "sale_items_unit_cost_chk" CHECK("sale_items"."unit_cost_snapshot_minor" >= 0),
	CONSTRAINT "sale_items_discount_chk" CHECK("sale_items"."discount_minor" >= 0),
	CONSTRAINT "sale_items_line_total_chk" CHECK("sale_items"."line_total_minor" >= 0),
	CONSTRAINT "sale_items_vat_rate_chk" CHECK("sale_items"."vat_rate_percent" IN (0, 1, 10, 20))
);
--> statement-breakpoint
CREATE INDEX `idx_sale_items_org_sale` ON `sale_items` (`organization_id`,`sale_id`);--> statement-breakpoint
CREATE TABLE `sale_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`sale_id` text NOT NULL,
	`method` text NOT NULL,
	`amount_minor` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "sale_payments_method_chk" CHECK("sale_payments"."method" IN ('cash', 'card', 'credit')),
	CONSTRAINT "sale_payments_amount_chk" CHECK("sale_payments"."amount_minor" > 0)
);
--> statement-breakpoint
CREATE INDEX `idx_sale_payments_org_sale` ON `sale_payments` (`organization_id`,`sale_id`);--> statement-breakpoint
CREATE TABLE `sales` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`sale_number` text NOT NULL,
	`status` text DEFAULT 'completed' NOT NULL,
	`subtotal_minor` integer NOT NULL,
	`discount_minor` integer DEFAULT 0 NOT NULL,
	`total_minor` integer NOT NULL,
	`payment_method` text NOT NULL,
	`paid_minor` integer DEFAULT 0 NOT NULL,
	`change_minor` integer DEFAULT 0 NOT NULL,
	`customer_name` text,
	`note` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "sales_status_chk" CHECK("sales"."status" IN ('completed', 'partially_returned', 'returned')),
	CONSTRAINT "sales_payment_method_chk" CHECK("sales"."payment_method" IN ('cash', 'card', 'credit', 'mixed')),
	CONSTRAINT "sales_subtotal_chk" CHECK("sales"."subtotal_minor" >= 0),
	CONSTRAINT "sales_discount_chk" CHECK("sales"."discount_minor" >= 0),
	CONSTRAINT "sales_total_chk" CHECK("sales"."total_minor" >= 0),
	CONSTRAINT "sales_paid_chk" CHECK("sales"."paid_minor" >= 0),
	CONSTRAINT "sales_change_chk" CHECK("sales"."change_minor" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_sales_org_sale_number_uniq` ON `sales` (`organization_id`,`sale_number`);--> statement-breakpoint
CREATE INDEX `idx_sales_org_created` ON `sales` (`organization_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `stock_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`product_id` text NOT NULL,
	`movement_type` text NOT NULL,
	`quantity_delta_milli` integer NOT NULL,
	`unit_cost_minor` integer DEFAULT 0 NOT NULL,
	`reference_type` text,
	`reference_id` text,
	`note` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "stock_movements_type_chk" CHECK("stock_movements"."movement_type" IN ('stock_in', 'stock_out', 'adjustment', 'count', 'sale', 'sale_return')),
	CONSTRAINT "stock_movements_unit_cost_chk" CHECK("stock_movements"."unit_cost_minor" >= 0)
);
--> statement-breakpoint
CREATE INDEX `idx_stock_movements_org_product_created` ON `stock_movements` (`organization_id`,`product_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_stock_movements_org_created` ON `stock_movements` (`organization_id`,`created_at`);