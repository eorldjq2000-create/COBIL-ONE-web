-- PGR8-R4: EDI 파트너 열 보강, privacy-requests 및 support-access 자원 테이블 신설

-- 1. edi_partner 테이블 열 보강
alter table app.edi_partner
  add column if not exists transport text not null default 'PORTAL' check (transport in ('PORTAL', 'SFTP', 'VAN')),
  add column if not exists sender_id text,
  add column if not exists receiver_id text,
  add column if not exists format text not null default 'X12_004010' check (format in ('X12_004010', 'CUSTOM')),
  add column if not exists require_lot boolean not null default false,
  add column if not exists default_branch_uid text,
  add column if not exists mapping jsonb,
  add column if not exists mapping_version integer not null default 1,
  add column if not exists carrier_map jsonb,
  add column if not exists sftp jsonb,
  add column if not exists van jsonb,
  add column if not exists setup_fee jsonb,
  add column if not exists counters jsonb not null default '{"isa":0,"gs":0,"st":0}'::jsonb,
  add column if not exists last_test jsonb,
  add column if not exists credential_set boolean not null default false,
  add column if not exists secret_ref text,
  add column if not exists archived_at timestamptz;

-- 2. privacy_request 테이블 신설 (정보주체 요청)
create table if not exists app.privacy_request (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null,
  branch_id uuid,
  tax_unit_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  row_version bigint not null default 1,
  request_type text not null check (request_type in ('ACCESS', 'CORRECTION', 'DELETION', 'SUSPENSION')),
  subject_email_hash text not null,
  received_at timestamptz not null default clock_timestamp(),
  due_at timestamptz not null,
  status text not null default 'RECEIVED' check (status in ('RECEIVED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED')),
  handled_by uuid,
  memo text
);

create index if not exists idx_privacy_request_company_status on app.privacy_request (company_id, status);
create index if not exists idx_privacy_request_email_hash on app.privacy_request (company_id, subject_email_hash);

alter table app.privacy_request owner to cobil_owner;
alter table app.privacy_request enable row level security;
alter table app.privacy_request force row level security;
drop policy if exists privacy_request_scope on app.privacy_request;
create policy privacy_request_scope on app.privacy_request
  using (company_id = app.current_company_id() and
    (app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids())))
  with check (company_id = app.current_company_id() and
    (app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids())));
grant select, insert, update on app.privacy_request to cobil_app;

-- 3. support_access 테이블 신설 (고객 지원팀 접속 허용 기록)
create table if not exists app.support_access (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null,
  branch_id uuid,
  tax_unit_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  row_version bigint not null default 1,
  granted_by uuid not null,
  granted_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  scope text not null default 'READ_ONLY' check (scope in ('READ_ONLY', 'FULL')),
  revoked_at timestamptz,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'REVOKED', 'EXPIRED')),
  reason text
);

create index if not exists idx_support_access_company_status on app.support_access (company_id, status);

alter table app.support_access owner to cobil_owner;
alter table app.support_access enable row level security;
alter table app.support_access force row level security;
drop policy if exists support_access_scope on app.support_access;
create policy support_access_scope on app.support_access
  using (company_id = app.current_company_id() and
    (app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids())))
  with check (company_id = app.current_company_id() and
    (app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids())));
grant select, insert, update on app.support_access to cobil_app;
