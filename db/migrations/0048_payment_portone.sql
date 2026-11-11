-- 0048_payment_portone.sql: 포트원 v2 결제 흐름 지원 (app.payment 확장 및 라우팅 표)
alter table app.payment
  add column currency text not null default 'KRW' check (currency = 'KRW'),
  add column expires_at timestamptz,
  add column failure_reason text,
  add column quote_snapshot jsonb;

create table if not exists app.payment_webhook_route (
  provider text not null,
  provider_payment_id text not null,
  target_company_id uuid not null references app.company(id),
  actor_member_id uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (provider, provider_payment_id)
);
alter table app.payment_webhook_route owner to cobil_owner;
alter table app.payment_webhook_route enable row level security;
alter table app.payment_webhook_route force row level security;
create policy pwr_select on app.payment_webhook_route for select to cobil_app using (true);
create policy pwr_insert on app.payment_webhook_route for insert to cobil_app with check (target_company_id = app.current_company_id());
grant select, insert on app.payment_webhook_route to cobil_app;
