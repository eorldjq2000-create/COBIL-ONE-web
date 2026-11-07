-- 0017_withholding.sql
-- Withholding Filing and Year-End Settlement engine support

alter table app.withholding_filing
  add column if not exists result_snapshot jsonb,
  add column if not exists total_paid_krw bigint not null default 0,
  add column if not exists income_tax_krw bigint not null default 0,
  add column if not exists local_tax_krw bigint not null default 0;

create unique index if not exists uq_withholding_filing_period
  on app.withholding_filing (company_id, period_month)
  where status <> 'DISCARDED';

grant select, insert, update on app.withholding_filing to cobil_app;
grant select, insert, update on app.year_end_settlement to cobil_app;
