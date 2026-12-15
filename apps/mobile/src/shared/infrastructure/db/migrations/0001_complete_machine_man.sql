CREATE TABLE `categories` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`is_archived` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_categories_org_archived_sort` ON `categories` (`organization_id`,`is_archived`,`sort_order`,`name`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`category_id` text,
	`name` text NOT NULL,
	`barcode` text,
	`sku` text,
	`purchase_price_minor` integer DEFAULT 0 NOT NULL,
	`sale_price_minor` integer DEFAULT 0 NOT NULL,
	`vat_rate_percent` integer DEFAULT 20 NOT NULL,
	`unit` text DEFAULT 'piece' NOT NULL,
	`min_stock_milli` integer DEFAULT 0 NOT NULL,
	`image_uri` text,
	`is_archived` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "products_purchase_price_chk" CHECK("products"."purchase_price_minor" >= 0),
	CONSTRAINT "products_sale_price_chk" CHECK("products"."sale_price_minor" >= 0),
	CONSTRAINT "products_vat_rate_chk" CHECK("products"."vat_rate_percent" IN (0, 1, 10, 20)),
	CONSTRAINT "products_unit_chk" CHECK("products"."unit" IN ('piece', 'kg', 'g', 'liter', 'ml', 'pack', 'box', 'meter')),
	CONSTRAINT "products_min_stock_chk" CHECK("products"."min_stock_milli" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `idx_products_org_barcode_active_uniq` ON `products` (`organization_id`,`barcode`) WHERE "products"."barcode" IS NOT NULL AND "products"."is_archived" = 0;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_products_org_sku_active_uniq` ON `products` (`organization_id`,`sku`) WHERE "products"."sku" IS NOT NULL AND "products"."is_archived" = 0;--> statement-breakpoint
CREATE INDEX `idx_products_org_barcode` ON `products` (`organization_id`,`barcode`);--> statement-breakpoint
CREATE INDEX `idx_products_org_name` ON `products` (`organization_id`,`name`);--> statement-breakpoint
CREATE INDEX `idx_products_org_archived_name` ON `products` (`organization_id`,`is_archived`,`name`);--> statement-breakpoint
CREATE INDEX `idx_products_org_category` ON `products` (`organization_id`,`category_id`);