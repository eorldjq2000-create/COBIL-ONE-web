-- PGR2A: 본사 운영자(플랫폼 관리자) 신원과 대리접속 완성 (0003_platform_auth.sql)

-- 1. 본사 운영자 테이블 (회사 범위가 아니므로 company_id 없음)
create table app.platform_operator (
  id uuid primary key default app.uuidv7(),
  auth_user_id uuid not null unique,
  display_name text not null,
  status text not null default 'ACTIVE' check(status in ('ACTIVE','SUSPENDED')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

alter table app.platform_operator enable row level security;
alter table app.platform_operator force row level security;
-- 정책 없음 (= cobil_app 직접 접근 0건). cobil_app에 테이블 권한을 주지 않는다.

-- 2. 신원 해석 함수 (cobil_app 호출용 SECURITY DEFINER)
create or replace function app.resolve_identity(p_auth_user_id uuid)
returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_op record;
  v_today date;
  v_memberships jsonb;
begin
  select id, status into v_op
  from app.platform_operator
  where auth_user_id = p_auth_user_id;

  v_today := (clock_timestamp() at time zone 'Asia/Seoul')::date;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'company_id', ms.company_id,
        'member_id', ms.member_id,
        'membership_id', ms.id,
        'status', ms.status,
        'valid_from', ms.valid_from,
        'valid_to', ms.valid_to
      ) order by ms.company_id, ms.id
    ),
    '[]'::jsonb
  ) into v_memberships
  from app.membership ms
  join app.member m on m.id = ms.member_id and m.company_id = ms.company_id
  where m.auth_user_id = p_auth_user_id
    and ms.status = 'ACTIVE'
    and ms.valid_from <= v_today
    and (ms.valid_to is null or ms.valid_to >= v_today);

  return jsonb_build_object(
    'operator',
    case
      when v_op.id is not null then jsonb_build_object('id', v_op.id, 'status', v_op.status)
      else null
    end,
    'memberships',
    v_memberships
  );
end; $$;

grant execute on function app.resolve_identity(uuid) to cobil_app;

-- 3. 대리접속 대상 멤버십 열 코멘트 (target_member_id -> membership.id 의미 통일)
comment on column app.impersonation_approval.target_member_id is 'membership.id';
comment on column app.impersonation_session.target_member_id is 'membership.id';

-- 4. 대리접속 실패/성공 시도 기록 테이블 (함수 내부에서만 INSERT)
create table app.impersonation_attempt (
  id uuid primary key default app.uuidv7(),
  operator_id uuid not null,
  company_id uuid not null,
  succeeded boolean not null,
  attempted_at timestamptz not null default clock_timestamp()
);

alter table app.impersonation_attempt enable row level security;
alter table app.impersonation_attempt force row level security;
-- 정책 없음. 함수 안에서만 INSERT. cobil_app 권한 없음.

-- 5. 대리접속 시작 함수 (운영자 전용 SECURITY DEFINER)
create or replace function app.start_impersonation(
  p_operator_id uuid,
  p_company_id uuid,
  p_code_hash bytea,
  p_allowed text[],
  p_minutes int
) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_fail_count int;
  v_approval record;
  v_session_id uuid;
  v_now timestamptz;
  v_expires_at timestamptz;
  v_banner text := '본사 운영자가 읽기 전용으로 접속 중입니다';
begin
  perform pg_advisory_xact_lock(hashtextextended(p_operator_id::text || ':' || p_company_id::text, 0));

  select count(*) into v_fail_count
  from app.impersonation_attempt
  where operator_id = p_operator_id
    and company_id = p_company_id
    and succeeded = false
    and attempted_at >= clock_timestamp() - interval '10 minutes';

  if v_fail_count >= 5 then
    return jsonb_build_object('ok', false, 'error', 'TOO_MANY_ATTEMPTS');
  end if;

  select * into v_approval
  from app.impersonation_approval
  where company_id = p_company_id
    and approval_code_hash = p_code_hash
    and status = 'APPROVED'
    and expires_at > clock_timestamp()
  for update;

  if v_approval is null then
    insert into app.impersonation_attempt (operator_id, company_id, succeeded)
    values (p_operator_id, p_company_id, false);
    return jsonb_build_object('ok', false, 'error', 'APPROVAL_INVALID');
  end if;

  insert into app.impersonation_attempt (operator_id, company_id, succeeded)
  values (p_operator_id, p_company_id, true);

  update app.impersonation_approval
  set status = 'EXPIRED'
  where id = v_approval.id;

  v_session_id := app.uuidv7();
  v_now := clock_timestamp();
  v_expires_at := least(v_now + (p_minutes || ' minutes')::interval, v_approval.expires_at + interval '60 minutes');

  insert into app.impersonation_session (
    id, company_id, approval_id, actor_id, target_member_id,
    mfa_verified_at, starts_at, expires_at,
    allowed_resources, read_only, banner_text, status
  ) values (
    v_session_id, p_company_id, v_approval.id, p_operator_id, v_approval.target_member_id,
    v_now, v_now, v_expires_at,
    p_allowed, true, v_banner, 'ACTIVE'
  );

  return jsonb_build_object(
    'ok', true,
    'session_id', v_session_id,
    'expires_at', v_expires_at,
    'banner_text', v_banner
  );
end; $$;

grant execute on function app.start_impersonation(uuid, uuid, bytea, text[], int) to cobil_app;

-- 6. begin_impersonation 재정의: 운영자 ACTIVE 확인 및 트랜잭션 읽기 전용 강제
create or replace function app.begin_impersonation(p_session_id uuid) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_sess record;
  v_req_id uuid;
  v_target_user_id uuid;
  v_op_status text;
begin
  select s.* into v_sess
  from app.impersonation_session s
  where s.id = p_session_id
    and s.status = 'ACTIVE'
    and s.expires_at > clock_timestamp();

  if v_sess is null then
    raise exception '유효하지 않거나 만료된 대리접속 세션입니다: %', p_session_id;
  end if;

  select status into v_op_status
  from app.platform_operator
  where id = v_sess.actor_id;

  if v_op_status is null or v_op_status != 'ACTIVE' then
    raise exception '유효하지 않거나 비활성화된 운영자입니다: %', v_sess.actor_id;
  end if;

  select ms.member_id into v_target_user_id
  from app.membership ms
  where ms.id = v_sess.target_member_id and ms.company_id = v_sess.company_id;

  if v_target_user_id is null then
    raise exception '대리접속 대상 멤버십을 찾을 수 없습니다: %', v_sess.target_member_id;
  end if;

  v_req_id := app.uuidv7();
  insert into app.request_context (id, company_id, user_id, impersonator_id, impersonation_session_id)
  values (v_req_id, v_sess.company_id, v_target_user_id, v_sess.actor_id, p_session_id);

  perform set_config('app.company_id', v_sess.company_id::text, true);
  perform set_config('app.actor_id', v_target_user_id::text, true);
  perform set_config('app.impersonator_id', v_sess.actor_id::text, true);
  perform set_config('app.impersonation_session_id', p_session_id::text, true);
  perform set_config('app.request_id', v_req_id::text, true);
  perform set_config('app.ctx_verified', 'true', true);
  perform set_config('app.company_wide', 'true', true);

  -- 7. 읽기 전용 강제(DB)
  perform set_config('transaction_read_only', 'on', true);

  return v_req_id;
end; $$;

-- 7. 대리접속 읽기 감사 기록 함수 (별도 사전 트랜잭션에서 호출)
create or replace function app.record_impersonation_read(
  p_session_id uuid,
  p_operator_id uuid,
  p_resource_type text,
  p_resource_id uuid,
  p_request_id text
) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_sess record;
begin
  select * into v_sess
  from app.impersonation_session
  where id = p_session_id
    and status = 'ACTIVE'
    and expires_at > clock_timestamp()
    and actor_id = p_operator_id;

  if v_sess is null then
    raise exception '유효하지 않거나 만료된 대리접속 세션입니다: %', p_session_id;
  end if;

  if not (p_resource_type = any(v_sess.allowed_resources)) then
    raise exception '허용되지 않은 대리접속 자원입니다: %', p_resource_type;
  end if;

  perform set_config('app.company_id', v_sess.company_id::text, true);

  insert into app.impersonation_action (
    id, company_id, session_id, actor_id, target_member_id,
    resource_type, resource_id, action, occurred_at, request_id
  ) values (
    app.uuidv7(), v_sess.company_id, p_session_id, p_operator_id, v_sess.target_member_id,
    p_resource_type, p_resource_id, 'READ', clock_timestamp(), p_request_id
  );

  return jsonb_build_object(
    'company_id', v_sess.company_id,
    'banner_text', v_sess.banner_text
  );
end; $$;

grant execute on function app.record_impersonation_read(uuid, uuid, text, uuid, text) to cobil_app;

-- 8. 대리접속 종료 함수
create or replace function app.end_impersonation(
  p_session_id uuid,
  p_operator_id uuid,
  p_member_auth_user_id uuid
) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_sess record;
  v_member_id uuid;
  v_has_manage boolean;
begin
  select * into v_sess
  from app.impersonation_session
  where id = p_session_id
  for update;

  if v_sess is null then
    return jsonb_build_object('ok', false, 'error', 'SESSION_NOT_FOUND');
  end if;

  if v_sess.status in ('ENDED', 'EXPIRED', 'REVOKED') then
    return jsonb_build_object('ok', false, 'error', 'ALREADY_ENDED');
  end if;

  if p_operator_id is not null then
    if v_sess.actor_id != p_operator_id then
      return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
    end if;
  elsif p_member_auth_user_id is not null then
    select m.id into v_member_id
    from app.member m
    join app.membership ms on ms.member_id = m.id and ms.company_id = v_sess.company_id
    where m.company_id = v_sess.company_id
      and (m.id = p_member_auth_user_id or m.auth_user_id = p_member_auth_user_id)
      and m.status = 'ACTIVE' and ms.status = 'ACTIVE'
      and ms.valid_from <= current_date
      and (ms.valid_to is null or ms.valid_to >= current_date)
    limit 1;

    if v_member_id is null then
      return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
    end if;

    select exists (
      select 1 from app.permission_grant g
      where g.company_id = v_sess.company_id
        and g.member_id = v_member_id
        and g.cancelled_at is null
        and g.valid_from <= clock_timestamp()
        and (g.valid_to is null or g.valid_to > clock_timestamp())
        and (g.action in ('*', 'admin', 'manage'))
        and (g.resource_type in ('*', 'impersonation_session', 'impersonation_approval'))
        and (g.scope_type = 'COMPANY')
    ) into v_has_manage;

    if not v_has_manage then
      return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
    end if;
  else
    return jsonb_build_object('ok', false, 'error', 'FORBIDDEN');
  end if;

  update app.impersonation_session
  set status = 'ENDED', ended_at = clock_timestamp()
  where id = v_sess.id;

  return jsonb_build_object('ok', true);
end; $$;

grant execute on function app.end_impersonation(uuid, uuid, uuid) to cobil_app;
