-- 0047_access_log_review.sql: 접속기록 정기 점검 결과(개인정보 안전성 확보조치 기준 제8조). 추가만 가능.
create table if not exists app.access_log_review (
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
  period_from date not null,
  period_to date not null,
  result text not null check (result in ('OK', 'ISSUE_FOUND')),
  note text not null default '' check (char_length(note) <= 500),
  findings jsonb not null default '[]'::jsonb check (jsonb_typeof(findings) = 'array'),
  reviewed_by uuid not null default app.current_actor_id(),
  reviewed_at timestamptz not null default clock_timestamp(),
  check (period_to >= period_from),
  check (result = 'OK' or char_length(btrim(note)) > 0)
);

create index if not exists idx_access_log_review_company_period
  on app.access_log_review (company_id, period_from desc);

alter table app.access_log_review owner to cobil_owner;
alter table app.access_log_review enable row level security;
alter table app.access_log_review force row level security;

drop policy if exists access_log_review_scope on app.access_log_review;
create policy access_log_review_scope on app.access_log_review
  using (company_id = app.current_company_id())
  with check (company_id = app.current_company_id());

revoke all on app.access_log_review from cobil_app;
grant select, insert on app.access_log_review to cobil_app;

drop trigger if exists audit_mutation on app.access_log_review;
create trigger audit_mutation
  after insert or update or delete on app.access_log_review
  for each row execute function app.record_audit_event();
