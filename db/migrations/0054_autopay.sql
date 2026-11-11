-- 0054_autopay.sql: 자동결제(빌링키·구독 갱신 라우팅 표)
create table if not exists app.billing_key (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null references app.company(id),
  branch_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  row_version bigint not null default 1,
  provider text not null default 'PORTONE' check (provider = 'PORTONE'),
  billing_key_enc bytea not null,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'REVOKED')),
  issued_at timestamptz not null default clock_timestamp(),
  revoked_at timestamptz,
  check ((status = 'REVOKED') = (revoked_at is not null))
);

create index if not exists idx_billing_key_company_id on app.billing_key(company_id);
create unique index if not exists billing_key_one_active on app.billing_key(company_id) where status = 'ACTIVE';

alter table app.billing_key owner to cobil_owner;
alter table app.billing_key enable row level security;
alter table app.billing_key force row level security;

drop policy if exists billing_key_scope on app.billing_key;
create policy billing_key_scope on app.billing_key
  using (company_id = app.current_company_id())
  with check (company_id = app.current_company_id());

revoke all on app.billing_key from cobil_app;
grant select, insert, update on app.billing_key to cobil_app;

drop trigger if exists audit_mutation on app.billing_key;
create trigger audit_mutation
  after insert or update or delete on app.billing_key
  for each row execute function app.record_audit_event();

select app.register_audit_redaction_column('billing_key', 'billing_key_enc');

-- 2. app.subscription 확장
alter table app.subscription
  add column if not exists auto_renew boolean not null default false,
  add column if not exists renewal_attempts int not null default 0 check (renewal_attempts between 0 and 10),
  add column if not exists next_attempt_at timestamptz;

-- 3. app.payment 확장
alter table app.payment
  add column if not exists renewal_key text;

create unique index if not exists payment_renewal_once
  on app.payment(company_id, renewal_key)
  where renewal_key is not null and status in ('PENDING', 'PAID');

-- 4. app.subscription_renewal_route
create table if not exists app.subscription_renewal_route (
  subscription_id uuid primary key,
  target_company_id uuid not null references app.company(id),
  actor_member_id uuid not null,
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists subscription_renewal_route_company_idx
  on app.subscription_renewal_route(target_company_id);

alter table app.subscription_renewal_route owner to cobil_owner;
alter table app.subscription_renewal_route enable row level security;
alter table app.subscription_renewal_route force row level security;

create policy srr_select on app.subscription_renewal_route
  for select to cobil_app using (true);
create policy srr_insert on app.subscription_renewal_route
  for insert to cobil_app with check (target_company_id = app.current_company_id());
create policy srr_update on app.subscription_renewal_route
  for update to cobil_app
  using (target_company_id = app.current_company_id())
  with check (target_company_id = app.current_company_id());

grant select, insert, update on app.subscription_renewal_route to cobil_app;
