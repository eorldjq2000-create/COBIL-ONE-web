-- PGR5-ATT: KST attendance aggregation and append-only approved leave posting.
alter table app.attendance_day
  add column late_minutes integer not null default 0 check(late_minutes >= 0),
  add column early_minutes integer not null default 0 check(early_minutes >= 0),
  add column night_minutes integer not null default 0 check(night_minutes >= 0),
  add column holiday_minutes integer not null default 0 check(holiday_minutes >= 0);
alter table app.shift_assignment add column is_holiday boolean not null default false;
alter table app.module_closing_lock drop constraint module_closing_lock_module_type_check;
alter table app.module_closing_lock add constraint module_closing_lock_module_type_check
  check(module_type in ('SALES','PURCHASE','INVENTORY','PAYROLL','ACCOUNTING','MRP','ATTENDANCE'));

create index attendance_event_employee_time on app.attendance_event(company_id, employee_id, occurred_at);
create index attendance_event_correction on app.attendance_event(company_id, correction_of_id)
  where correction_of_id is not null;
create unique index leave_request_single_use on app.leave_ledger(company_id, source_id)
  where source_type = 'LEAVE_REQUEST' and event_type = 'USE' and reversal_of_id is null;

-- The source and closing writers take the same lock BEFORE acquiring row locks.
-- A row trigger additionally covers trusted administrative writes without a context.
create function app.attendance_statement_lock() returns trigger
language plpgsql set search_path = app, pg_temp as $$
begin
  if app.current_company_id() is not null then
    perform pg_advisory_xact_lock(hashtextextended('attendance:' || app.current_company_id()::text, 0));
  end if;
  return null;
end; $$;

create function app.attendance_row_lock() returns trigger
language plpgsql set search_path = app, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('attendance:' || coalesce(new.company_id, old.company_id)::text, 0));
  return coalesce(new, old);
end; $$;

do $$
declare t text;
begin
  foreach t in array array['employee','attendance_event','attendance_day','shift_pattern',
    'shift_assignment','leave_request','leave_policy','leave_ledger','module_closing_lock'] loop
    execute format('create trigger attendance_lock_statement before insert or update or delete on app.%I
      for each statement execute function app.attendance_statement_lock()', t);
    execute format('create trigger attendance_lock_row before insert or update or delete on app.%I
      for each row execute function app.attendance_row_lock()', t);
  end loop;
end; $$;

-- A company closing must remain visible even when its row has a different branch.
-- This read-only definer validates the verified request AND the approval grant.
create function app.attendance_assert_open(p_from date, p_to date, p_branch uuid default null)
returns void language plpgsql security definer set search_path = app, pg_temp as $$
declare cid uuid := app.current_company_id();
begin
  if cid is null or app.current_request_id() is null or not app.can(app.current_actor_id(), 'approve',
    jsonb_build_object('type', 'attendance_day', 'branch_id', p_branch)) then
    raise exception using errcode = '42501', message = 'ATTENDANCE_PERMISSION_REQUIRED';
  end if;
  if p_from is null or p_to is null or p_to < p_from then
    raise exception using errcode = '23514', message = 'INVALID_ATTENDANCE_PERIOD';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('attendance:' || cid::text, 0));
  if exists (select 1 from app.module_closing_lock m where m.company_id = cid
    and m.module_type in ('ATTENDANCE','PAYROLL') and m.is_locked and m.cancelled_at is null
    and date_trunc('month', m.lock_year_month)::date between
      date_trunc('month', p_from)::date and date_trunc('month', p_to)::date) then
    raise exception using errcode = '23514', message = 'ATTENDANCE_PERIOD_CLOSED';
  end if;
end; $$;

create function app.guard_attendance_day() returns trigger
language plpgsql security definer set search_path = app, pg_temp as $$
declare cid uuid := coalesce(new.company_id, old.company_id);
begin
  if session_user = 'cobil_app' and app.current_company_id() is distinct from cid then
    raise exception using errcode = '42501', message = 'ATTENDANCE_CONTEXT_REQUIRED';
  end if;
  if tg_op <> 'INSERT' and (old.status <> 'OPEN' or old.cancelled_at is not null) then
    raise exception using errcode = '23514', message = 'ATTENDANCE_RESULT_IMMUTABLE';
  end if;
  if exists (select 1 from app.module_closing_lock m where m.company_id = cid
    and m.module_type in ('ATTENDANCE','PAYROLL') and m.is_locked and m.cancelled_at is null
    and date_trunc('month', m.lock_year_month)::date in
      (date_trunc('month', new.work_date)::date, date_trunc('month', old.work_date)::date)) then
    raise exception using errcode = '23514', message = 'ATTENDANCE_PERIOD_CLOSED';
  end if;
  return coalesce(new, old);
end; $$;
create trigger attendance_result_guard before insert or update or delete on app.attendance_day
  for each row execute function app.guard_attendance_day();

-- A posted request cannot silently change the quantity represented by its ledger.
-- Corrections need a future explicit reversal workflow, not an in-place mutation.
create function app.guard_posted_attendance_leave() returns trigger
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  if session_user = 'cobil_app' and app.current_company_id() is distinct from old.company_id then
    raise exception using errcode = '42501', message = 'ATTENDANCE_CONTEXT_REQUIRED';
  end if;
  if exists (select 1 from app.leave_ledger l where l.company_id = old.company_id
    and l.source_type = 'LEAVE_REQUEST' and l.source_id = old.id and l.event_type = 'USE') then
    raise exception using errcode = '23514', message = 'POSTED_LEAVE_IMMUTABLE';
  end if;
  return coalesce(new, old);
end; $$;
create trigger attendance_posted_leave_guard before update or delete on app.leave_request
  for each row execute function app.guard_posted_attendance_leave();

revoke all on function app.attendance_statement_lock(), app.attendance_row_lock(),
  app.attendance_assert_open(date,date,uuid), app.guard_attendance_day(),
  app.guard_posted_attendance_leave() from public;
grant execute on function app.attendance_statement_lock(), app.attendance_row_lock(),
  app.attendance_assert_open(date,date,uuid), app.guard_attendance_day(),
  app.guard_posted_attendance_leave() to cobil_app;
