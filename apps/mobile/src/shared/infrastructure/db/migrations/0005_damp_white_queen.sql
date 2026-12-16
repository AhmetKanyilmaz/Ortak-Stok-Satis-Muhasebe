PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_products` (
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
	CONSTRAINT "products_purchase_price_chk" CHECK("__new_products"."purchase_price_minor" >= 0),
	CONSTRAINT "products_sale_price_chk" CHECK("__new_products"."sale_price_minor" >= 0),
	CONSTRAINT "products_vat_rate_chk" CHECK("__new_products"."vat_rate_percent" >= 0 AND "__new_products"."vat_rate_percent" <= 100),
	CONSTRAINT "products_unit_chk" CHECK("__new_products"."unit" IN ('piece', 'kg', 'g', 'liter', 'ml', 'pack', 'box', 'meter')),
	CONSTRAINT "products_min_stock_chk" CHECK("__new_products"."min_stock_milli" >= 0)
);
--> statement-breakpoint
INSERT INTO `__new_products`("id", "organization_id", "category_id", "name", "barcode", "sku", "purchase_price_minor", "sale_price_minor", "vat_rate_percent", "unit", "min_stock_milli", "image_uri", "is_archived", "created_at", "updated_at") SELECT "id", "organization_id", "category_id", "name", "barcode", "sku", "purchase_price_minor", "sale_price_minor", "vat_rate_percent", "unit", "min_stock_milli", "image_uri", "is_archived", "created_at", "updated_at" FROM `products`;--> statement-breakpoint
DROP TABLE `products`;--> statement-breakpoint
ALTER TABLE `__new_products` RENAME TO `products`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_products_org_barcode_active_uniq` ON `products` (`organization_id`,`barcode`) WHERE "products"."barcode" IS NOT NULL AND "products"."is_archived" = 0;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_products_org_sku_active_uniq` ON `products` (`organization_id`,`sku`) WHERE "products"."sku" IS NOT NULL AND "products"."is_archived" = 0;--> statement-breakpoint
CREATE INDEX `idx_products_org_barcode` ON `products` (`organization_id`,`barcode`);--> statement-breakpoint
CREATE INDEX `idx_products_org_name` ON `products` (`organization_id`,`name`);--> statement-breakpoint
CREATE INDEX `idx_products_org_archived_name` ON `products` (`organization_id`,`is_archived`,`name`);--> statement-breakpoint
CREATE INDEX `idx_products_org_category` ON `products` (`organization_id`,`category_id`);