-- 0074_leave_entitlement_judgement.sql: PGR161 연차 출근율 판정 스냅샷(설계 leave-attendance-80 SPEC §9). 0 부여도 사유와 함께 남기고 FINAL 은 취소 말고 바꾸지 않는다
alter table app.leave_entitlement_check
  add column status text not null default 'FINAL' check (status in ('FINAL', 'PROVISIONAL')),
  add column reason text check (reason in ('NO_WORKDAYS', 'MONTH_NOT_PERFECT', 'BELOW_80_NO_PERFECT_MONTH')),
  add column period_start date,
  add column scheduled_days integer check (scheduled_days >= 0),
  add column excluded_days integer check (excluded_days >= 0),
  add column attended_days integer check (attended_days >= 0),
  add column perfect_months integer check (perfect_months >= 0),
  add column absent_dates date[] not null default '{}',
  add column flags text[] not null default '{}'
    check (flags <@ array['UNVERIFIED', 'UNMAPPED_LEAVE_TYPE', 'DATA_ERROR', 'HOLIDAYS_UNAVAILABLE', 'PENDING_LEAVE']::text[]),
  add column effective_from date;
alter table app.leave_entitlement_check drop constraint leave_entitlement_check_granted_hours_check;
alter table app.leave_entitlement_check add constraint leave_entitlement_check_hours_reason check (
  (granted_hours > 0 and reason is null) or (granted_hours = 0 and reason is not null));
create function app.guard_final_entitlement_check() returns trigger
language plpgsql set search_path = app, pg_temp as $$
begin
  if old.status = 'FINAL' and (to_jsonb(new) - array['updated_at', 'updated_by', 'row_version', 'cancelled_at', 'cancelled_by', 'cancel_reason'])
      is distinct from (to_jsonb(old) - array['updated_at', 'updated_by', 'row_version', 'cancelled_at', 'cancelled_by', 'cancel_reason']) then
    raise exception using errcode = '23514', message = 'FINAL_ENTITLEMENT_IMMUTABLE';
  end if;
  return new;
end; $$;
create trigger final_entitlement_check_guard before update on app.leave_entitlement_check
  for each row execute function app.guard_final_entitlement_check();
revoke all on function app.guard_final_entitlement_check() from public;
grant execute on function app.guard_final_entitlement_check() to cobil_app;
