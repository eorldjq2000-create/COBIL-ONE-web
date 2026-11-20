-- 0073_leave_accrual.sql: PGR151 PG 연차 발생·잔여·승인 차감 스키마 (설계 pg-leave-accrual SPEC §1·§2·§5·§7)

-- 1. 법정 정책(SPEC §1): 모양 고정, 회사·종류마다 하나, 규칙 변경·취소 금지
alter table app.leave_policy add constraint leave_policy_statutory_shape check (
  coalesce(accrual_rule->>'accrual', '') not in ('STATUTORY_ANNUAL', 'STATUTORY_MONTHLY')
  or (accrual_rule = jsonb_build_object('v', 1, 'unit', 'HOUR', 'accrual', accrual_rule->>'accrual')
      and valid_to is null and branch_id is null)
);
create unique index leave_policy_statutory_one on app.leave_policy(company_id, (accrual_rule->>'accrual'))
  where cancelled_at is null and accrual_rule->>'accrual' in ('STATUTORY_ANNUAL', 'STATUTORY_MONTHLY');

create function app.guard_statutory_leave_policy() returns trigger
language plpgsql set search_path = app, pg_temp as $$
begin
  if coalesce(old.accrual_rule->>'accrual', '') in ('STATUTORY_ANNUAL', 'STATUTORY_MONTHLY') then
    if new.accrual_rule is distinct from old.accrual_rule or new.cancelled_at is not null then
      raise exception using errcode = '23514', message = 'STATUTORY_LEAVE_POLICY_IMMUTABLE';
    end if;
  elsif coalesce(new.accrual_rule->>'accrual', '') in ('STATUTORY_ANNUAL', 'STATUTORY_MONTHLY') then
    raise exception using errcode = '23514', message = 'STATUTORY_LEAVE_POLICY_IMMUTABLE';
  end if;
  return new;
end; $$;
create trigger statutory_leave_policy_guard before update on app.leave_policy
  for each row execute function app.guard_statutory_leave_policy();

-- 2. 원장(SPEC §5·§7): 조정 사유, 역분개는 원 행마다 한 번
alter table app.leave_ledger add column reason text;
alter table app.leave_ledger add constraint leave_ledger_adjust_reason check (
  event_type <> 'ADJUST' or char_length(btrim(coalesce(reason, ''))) between 1 and 500
);
create unique index leave_ledger_single_reversal on app.leave_ledger(company_id, reversal_of_id)
  where reversal_of_id is not null;

-- 3. 부여 기록(SPEC §2). _record_template 은 0001 끝에서 지워져 0018_budget.sql 처럼 공통 열을 풀어 쓴다
create table app.leave_entitlement_check (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null references app.company(id),
  branch_id uuid,
  tax_unit_id uuid,
  employee_id uuid not null,
  leave_policy_id uuid not null,
  basis text not null check (basis in ('MONTHLY_ACCRUAL', 'ANNIVERSARY', 'FISCAL_PRORATED', 'FISCAL_ANNUAL', 'LOW_ATTENDANCE_MONTHLY')),
  grant_date date not null,
  expire_date date not null,
  granted_hours integer not null check (granted_hours > 0),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  row_version bigint not null default 1,
  unique (company_id, id),
  check (expire_date >= grant_date),
  check ((cancelled_at is null and cancelled_by is null and cancel_reason is null)
      or (cancelled_at is not null and cancelled_by is not null and nullif(btrim(cancel_reason), '') is not null)),
  foreign key (company_id, employee_id) references app.employee(company_id, id),
  foreign key (company_id, leave_policy_id) references app.leave_policy(company_id, id)
);
create unique index leave_entitlement_check_once
  on app.leave_entitlement_check(company_id, employee_id, leave_policy_id, grant_date) where cancelled_at is null;
create index leave_entitlement_check_policy on app.leave_entitlement_check(company_id, leave_policy_id);

alter table app.leave_entitlement_check owner to cobil_owner;
alter table app.leave_entitlement_check enable row level security;
alter table app.leave_entitlement_check force row level security;
create policy company_branch_scope on app.leave_entitlement_check
  using (company_id = app.current_company_id()
    and (branch_id is null or app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids())))
  with check (company_id = app.current_company_id()
    and (branch_id is null or app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids())));
revoke all on app.leave_entitlement_check from cobil_app;
grant select, insert, update on app.leave_entitlement_check to cobil_app;
create trigger enforce_scope before insert or update on app.leave_entitlement_check
  for each row execute function app.enforce_scope_company();
create trigger touch_audit before update on app.leave_entitlement_check
  for each row execute function app.touch_audit_columns();
create trigger audit_mutation after insert or update or delete on app.leave_entitlement_check
  for each row execute function app.record_audit_event();

-- 4. 발생 실행 주체(SPEC §2). 정책은 0054_autopay.sql 의 subscription_renewal_route 와 같다
create table app.leave_accrual_route (
  company_id uuid primary key references app.company(id),
  actor_member_id uuid not null,
  updated_at timestamptz not null default clock_timestamp()
);
alter table app.leave_accrual_route owner to cobil_owner;
alter table app.leave_accrual_route enable row level security;
alter table app.leave_accrual_route force row level security;
create policy lar_select on app.leave_accrual_route
  for select to cobil_app using (true);
create policy lar_insert on app.leave_accrual_route
  for insert to cobil_app with check (company_id = app.current_company_id());
create policy lar_update on app.leave_accrual_route
  for update to cobil_app
  using (company_id = app.current_company_id())
  with check (company_id = app.current_company_id());
grant select, insert, update on app.leave_accrual_route to cobil_app;

-- 5. 게시 휴가 가드(SPEC §5): 역분개 없는 USE 가 있을 때만 막는다. 세션·회사 검사 줄은 0015 그대로
create or replace function app.guard_posted_attendance_leave() returns trigger
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  if session_user = 'cobil_app' and app.current_company_id() is distinct from old.company_id then
    raise exception using errcode = '42501', message = 'ATTENDANCE_CONTEXT_REQUIRED';
  end if;
  if exists (select 1 from app.leave_ledger l where l.company_id = old.company_id
    and l.source_type = 'LEAVE_REQUEST' and l.source_id = old.id and l.event_type = 'USE'
    and l.reversal_of_id is null
    and not exists (select 1 from app.leave_ledger r where r.company_id = l.company_id and r.reversal_of_id = l.id)) then
    raise exception using errcode = '23514', message = 'POSTED_LEAVE_IMMUTABLE';
  end if;
  return coalesce(new, old);
end; $$;

-- 6. 마감 확인(SPEC §5): 0015 attendance_assert_open 의 마감 조회와 같다. 다른 지점 마감 행도 보이게 정의자
create function app.leave_period_closed(p_from date, p_to date) returns boolean
language plpgsql stable security definer set search_path = app, pg_temp as $$
declare cid uuid := app.current_company_id();
begin
  if cid is null or app.current_request_id() is null then
    raise exception using errcode = '42501', message = 'LEAVE_CONTEXT_REQUIRED';
  end if;
  return exists (select 1 from app.module_closing_lock m where m.company_id = cid
    and m.module_type in ('ATTENDANCE','PAYROLL') and m.is_locked and m.cancelled_at is null
    and date_trunc('month', m.lock_year_month)::date between
      date_trunc('month', p_from)::date and date_trunc('month', p_to)::date);
end; $$;

revoke all on function app.guard_statutory_leave_policy(), app.leave_period_closed(date, date) from public;
grant execute on function app.guard_statutory_leave_policy(), app.leave_period_closed(date, date) to cobil_app;
