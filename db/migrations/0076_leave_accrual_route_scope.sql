-- 0076_leave_accrual_route_scope.sql: PGR169 완성점검 M5·M3. 실행 주체 표 읽기를 자기 회사 + 요청 컨텍스트 없는 연결(크론)로 좁히고, 발생 크론이 마감 월을 읽는 정의자 함수를 더한다
-- 1. 0073:92-93 lar_select using (true) 교체. 요청 안(begin_request 가 app.company_id 를 세운 트랜잭션)에서는 자기 회사 행만, app.company_id 를 세우지 않은 연결(크론 runLeaveAccrual)만 모든 행을 본다. 위조된 컨텍스트(검증 안 됨)는 둘 다 아니라 0행
drop policy lar_select on app.leave_accrual_route;
create policy lar_select on app.leave_accrual_route for select to cobil_app
  using (company_id = app.current_company_id() or coalesce(current_setting('app.company_id', true), '') = '');

-- 2. 마감 월 목록(SPEC §9 확정 조건, 완성점검 M3): 0073 leave_period_closed 와 같은 조회·같은 컨텍스트 검사. 다른 지점 마감 행도 보이게 정의자
create function app.leave_closed_months() returns setof text
language plpgsql stable security definer set search_path = app, pg_temp as $$
declare cid uuid := app.current_company_id();
begin
  if cid is null or app.current_request_id() is null then
    raise exception using errcode = '42501', message = 'LEAVE_CONTEXT_REQUIRED';
  end if;
  return query select distinct to_char(date_trunc('month', m.lock_year_month), 'YYYY-MM') from app.module_closing_lock m
    where m.company_id = cid and m.module_type in ('ATTENDANCE','PAYROLL') and m.is_locked and m.cancelled_at is null;
end; $$;

revoke all on function app.leave_closed_months() from public;
grant execute on function app.leave_closed_months() to cobil_app;
