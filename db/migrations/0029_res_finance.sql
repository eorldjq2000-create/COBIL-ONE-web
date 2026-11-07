-- 0029_res_finance.sql
-- PGR8-R5: Add opening_accumulated_depreciation_krw to app.fixed_asset

alter table app.fixed_asset
  add column if not exists opening_accumulated_depreciation_krw bigint not null default 0
  check (opening_accumulated_depreciation_krw >= 0);
