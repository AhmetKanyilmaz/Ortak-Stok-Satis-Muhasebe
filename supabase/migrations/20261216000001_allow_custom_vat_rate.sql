-- Allow custom integer VAT (KDV) rates between 0 and 100 percent
alter table public.products
  drop constraint if exists products_vat_rate_percent_check;

alter table public.products
  add constraint products_vat_rate_percent_check
  check (vat_rate_percent between 0 and 100);
