PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_sale_items` (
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
	CONSTRAINT "sale_items_qty_chk" CHECK("__new_sale_items"."quantity_milli" > 0),
	CONSTRAINT "sale_items_returned_qty_chk" CHECK("__new_sale_items"."returned_quantity_milli" >= 0),
	CONSTRAINT "sale_items_unit_price_chk" CHECK("__new_sale_items"."unit_price_minor" >= 0),
	CONSTRAINT "sale_items_unit_cost_chk" CHECK("__new_sale_items"."unit_cost_snapshot_minor" >= 0),
	CONSTRAINT "sale_items_discount_chk" CHECK("__new_sale_items"."discount_minor" >= 0),
	CONSTRAINT "sale_items_line_total_chk" CHECK("__new_sale_items"."line_total_minor" >= 0),
	CONSTRAINT "sale_items_vat_rate_chk" CHECK("__new_sale_items"."vat_rate_percent" >= 0 AND "__new_sale_items"."vat_rate_percent" <= 100)
);
--> statement-breakpoint
INSERT INTO `__new_sale_items`("id", "organization_id", "sale_id", "product_id", "product_name_snapshot", "quantity_milli", "returned_quantity_milli", "unit_price_minor", "unit_cost_snapshot_minor", "discount_minor", "line_total_minor", "vat_rate_percent") SELECT "id", "organization_id", "sale_id", "product_id", "product_name_snapshot", "quantity_milli", "returned_quantity_milli", "unit_price_minor", "unit_cost_snapshot_minor", "discount_minor", "line_total_minor", "vat_rate_percent" FROM `sale_items`;--> statement-breakpoint
DROP TABLE `sale_items`;--> statement-breakpoint
ALTER TABLE `__new_sale_items` RENAME TO `sale_items`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `idx_sale_items_org_sale` ON `sale_items` (`organization_id`,`sale_id`);