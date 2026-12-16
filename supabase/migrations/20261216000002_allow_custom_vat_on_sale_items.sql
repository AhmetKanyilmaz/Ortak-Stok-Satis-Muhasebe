-- Allow custom integer VAT (KDV) rates between 0 and 100 percent on sale_items
alter table public.sale_items
  drop constraint if exists sale_items_vat_rate_percent_check;

alter table public.sale_items
  add constraint sale_items_vat_rate_percent_check
  check (vat_rate_percent between 0 and 100);
