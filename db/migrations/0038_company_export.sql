-- 0038_company_export.sql: 회사 단위 데이터 내보내기(export) 작업 표 및 RLS 격리
create table if not exists app.company_export_job (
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
  requested_by uuid not null,
  status text not null default 'QUEUED' check (status in ('QUEUED', 'RUNNING', 'DONE', 'FAILED', 'EXPIRED')),
  format text not null default 'CSV_ZIP',
  scope jsonb not null default '{}'::jsonb,
  file_object_key text,
  file_size_bytes bigint not null default 0,
  checksum text,
  manifest jsonb,
  expires_at timestamptz,
  downloaded_at timestamptz,
  download_count integer not null default 0,
  error_message text
);

create index if not exists idx_company_export_job_company_status
  on app.company_export_job (company_id, status);

alter table app.company_export_job owner to cobil_owner;
alter table app.company_export_job enable row level security;
alter table app.company_export_job force row level security;

drop policy if exists company_export_job_scope on app.company_export_job;
create policy company_export_job_scope on app.company_export_job
  using (company_id = app.current_company_id())
  with check (company_id = app.current_company_id());

grant select, insert, update on app.company_export_job to cobil_app;

drop trigger if exists audit_mutation on app.company_export_job;
create trigger audit_mutation
  after insert or update or delete on app.company_export_job
  for each row execute function app.record_audit_event();

-- 민감 열 등록부 조회 헬퍼 (Security Definer)
create or replace function app.get_audit_redaction_registry()
returns table (table_name text, column_name text)
language sql security definer set search_path = pg_catalog, app, pg_temp as $$
  select table_name, column_name from app.audit_redaction_registry;
$$;
grant execute on function app.get_audit_redaction_registry() to cobil_app;

-- 다운로드 명시적 감사 기록 헬퍼 (Security Definer)
create or replace function app.log_company_export_download(p_job_id uuid, p_company_id uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
declare
  v_req_id text;
  v_actor_id uuid;
  v_impersonator_id uuid;
begin
  v_req_id := coalesce(app.current_request_id()::text, app.uuidv7()::text);
  v_actor_id := app.current_actor_id();
  v_impersonator_id := nullif(current_setting('app.impersonator_id', true), '')::uuid;

  insert into app.audit_event (
    company_id,
    actor_id,
    impersonator_id,
    action,
    resource_type,
    resource_id,
    request_id,
    occurred_at,
    diff_summary
  ) values (
    p_company_id,
    v_actor_id,
    v_impersonator_id,
    'EXPORT_DOWNLOAD',
    'company_export_job',
    p_job_id,
    v_req_id,
    clock_timestamp(),
    jsonb_build_object('event', 'download', 'job_id', p_job_id)
  );
end;
$$;
grant execute on function app.log_company_export_download(uuid, uuid) to cobil_app;
