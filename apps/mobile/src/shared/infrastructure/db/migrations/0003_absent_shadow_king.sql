CREATE TABLE `product_suppliers` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`product_id` text NOT NULL,
	`supplier_id` text NOT NULL,
	`supplier_sku` text,
	`last_purchase_price_minor` integer DEFAULT 0 NOT NULL,
	`lead_time_days` integer,
	`is_preferred` integer DEFAULT false NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "product_suppliers_price_chk" CHECK("product_suppliers"."last_purchase_price_minor" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_product_suppliers_org_prod_sup_uniq` ON `product_suppliers` (`organization_id`,`product_id`,`supplier_id`);--> statement-breakpoint
CREATE INDEX `idx_product_suppliers_org_supplier` ON `product_suppliers` (`organization_id`,`supplier_id`);--> statement-breakpoint
CREATE TABLE `purchase_order_items` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`purchase_order_id` text NOT NULL,
	`product_id` text NOT NULL,
	`ordered_quantity_milli` integer NOT NULL,
	`received_quantity_milli` integer DEFAULT 0 NOT NULL,
	`unit_cost_minor` integer DEFAULT 0 NOT NULL,
	`line_total_minor` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`purchase_order_id`) REFERENCES `purchase_orders`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "po_items_ordered_qty_chk" CHECK("purchase_order_items"."ordered_quantity_milli" > 0),
	CONSTRAINT "po_items_received_qty_chk" CHECK("purchase_order_items"."received_quantity_milli" >= 0),
	CONSTRAINT "po_items_unit_cost_chk" CHECK("purchase_order_items"."unit_cost_minor" >= 0),
	CONSTRAINT "po_items_line_total_chk" CHECK("purchase_order_items"."line_total_minor" >= 0)
);
--> statement-breakpoint
CREATE INDEX `idx_purchase_order_items_org_po` ON `purchase_order_items` (`organization_id`,`purchase_order_id`);--> statement-breakpoint
CREATE TABLE `purchase_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`supplier_id` text NOT NULL,
	`order_number` text NOT NULL,
	`status` text DEFAULT 'ordered' NOT NULL,
	`total_minor` integer DEFAULT 0 NOT NULL,
	`note` text,
	`ordered_at` integer,
	`received_at` integer,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "purchase_orders_status_chk" CHECK("purchase_orders"."status" IN ('draft', 'ordered', 'partially_received', 'received', 'cancelled')),
	CONSTRAINT "purchase_orders_total_chk" CHECK("purchase_orders"."total_minor" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_purchase_orders_org_number_uniq` ON `purchase_orders` (`organization_id`,`order_number`);--> statement-breakpoint
CREATE INDEX `idx_purchase_orders_org_status_created` ON `purchase_orders` (`organization_id`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_purchase_orders_org_supplier` ON `purchase_orders` (`organization_id`,`supplier_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `purchase_price_history` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`product_id` text NOT NULL,
	`supplier_id` text NOT NULL,
	`purchase_order_id` text,
	`unit_cost_minor` integer NOT NULL,
	`quantity_milli` integer NOT NULL,
	`recorded_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`purchase_order_id`) REFERENCES `purchase_orders`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "price_history_unit_cost_chk" CHECK("purchase_price_history"."unit_cost_minor" >= 0),
	CONSTRAINT "price_history_qty_chk" CHECK("purchase_price_history"."quantity_milli" > 0)
);
--> statement-breakpoint
CREATE INDEX `idx_purchase_price_history_org_prod` ON `purchase_price_history` (`organization_id`,`product_id`,`recorded_at`);--> statement-breakpoint
CREATE TABLE `supplier_payments` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`supplier_id` text NOT NULL,
	`purchase_order_id` text,
	`amount_minor` integer NOT NULL,
	`method` text NOT NULL,
	`note` text,
	`paid_at` integer NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`purchase_order_id`) REFERENCES `purchase_orders`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "supplier_payments_amount_chk" CHECK("supplier_payments"."amount_minor" > 0),
	CONSTRAINT "supplier_payments_method_chk" CHECK("supplier_payments"."method" IN ('cash', 'bank_transfer', 'card', 'other'))
);
--> statement-breakpoint
CREATE INDEX `idx_supplier_payments_org_supplier` ON `supplier_payments` (`organization_id`,`supplier_id`,`paid_at`);--> statement-breakpoint
CREATE TABLE `suppliers` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`contact_name` text,
	`phone` text,
	`email` text,
	`tax_number` text,
	`address` text,
	`note` text,
	`is_archived` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_suppliers_org_archived_name` ON `suppliers` (`organization_id`,`is_archived`,`name`);