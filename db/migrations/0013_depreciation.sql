-- 0013_depreciation.sql
-- Depreciation engine extensions:
-- 1. Add depreciation_method to app.fixed_asset
-- 2. Add book_value_after_krw to app.depreciation_schedule

alter table app.fixed_asset
  add column if not exists depreciation_method text not null default 'STRAIGHT_LINE'
  check (depreciation_method in ('STRAIGHT_LINE', 'DECLINING_BALANCE'));

alter table app.depreciation_schedule
  add column if not exists book_value_after_krw bigint not null default 0
  check (book_value_after_krw >= 0);
