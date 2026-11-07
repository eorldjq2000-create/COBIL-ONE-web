-- 0026_res_hr.sql: 인사 자원·열 보강 (PGR8-R2)

-- 1. evaluation: 업적 점수, 역량 점수, 평가자 유형, MBO 3단계 점수 및 상태
alter table app.evaluation
  add column if not exists achievement_score numeric(5,2),
  add column if not exists competency_score numeric(5,2),
  add column if not exists evaluator_type text check (evaluator_type is null or evaluator_type in ('SELF','MANAGER','EXECUTIVE','PEER')),
  add column if not exists self_score numeric(5,2),
  add column if not exists manager_score numeric(5,2),
  add column if not exists executive_score numeric(5,2),
  add column if not exists weighted_total_score numeric(5,2),
  add column if not exists grade text check (grade is null or grade in ('S','A','B','C','D')),
  add column if not exists mbo_status text check (mbo_status is null or mbo_status in ('SELF_PENDING','MANAGER_PENDING','EXECUTIVE_PENDING','COMPLETED'));

-- 2. project_task: 옛 CreateTaskSchema.planned_hours를 분으로 환산해 저장한다.
alter table app.project_task
  add column if not exists planned_minutes integer check (planned_minutes is null or planned_minutes >= 0);

-- 3. application: 별도 stage를 만들지 않고 기존 status 전이를 사용한다.

-- 4. download_log: 채용 문서 내려받기 감사 (append-only)
create table if not exists app.download_log (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null references app.company(id),
  branch_id uuid,
  created_by uuid,
  created_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  updated_at timestamptz not null default clock_timestamp(),
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  row_version integer not null default 1,
  applicant_id text not null,
  downloaded_by text not null,
  downloaded_at timestamptz not null default clock_timestamp()
);

alter table app.download_log enable row level security;
alter table app.download_log force row level security;

drop policy if exists download_log_company_select on app.download_log;
create policy download_log_company_select on app.download_log for select to cobil_app
  using (company_id = app.current_company_id());

drop policy if exists download_log_company_insert on app.download_log;
create policy download_log_company_insert on app.download_log for insert to cobil_app
  with check (company_id = app.current_company_id());

grant select, insert on app.download_log to cobil_app;

drop trigger if exists append_only_download_log on app.download_log;
create trigger append_only_download_log
  before update or delete on app.download_log
  for each row execute function app.reject_mutation();
