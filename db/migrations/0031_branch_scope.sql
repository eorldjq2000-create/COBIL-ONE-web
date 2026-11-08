-- 0031_branch_scope.sql: 지점 격리 권한 유도 및 감사 로그 민감정보 마스킹 강화

-- 1. 감사 로그 민감정보 마스킹 함수
create or replace function app.redact_audit_jsonb(p_data jsonb) returns jsonb
language sql immutable set search_path = pg_catalog, app as $$
  select case
    when p_data is null or jsonb_typeof(p_data) <> 'object' then p_data
    else coalesce(
      (
        select jsonb_object_agg(
          key,
          case
            when key ~* '(^encrypted_|_encrypted$|_ciphertext$|_hmac$|_hash$|secret|password|token|private_key|api_key|account_no|account_number|resident)'
            then '"[REDACTED]"'::jsonb
            else value
          end
        )
        from jsonb_each(p_data)
      ),
      '{}'::jsonb
    )
  end;
$$;

-- 2. 감사 트리거 함수 재정의: diff_summary 내 민감 열 마스킹 적용
create or replace function app.record_audit_event() returns trigger
language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
declare
  v_req_id uuid;
  v_actor_id uuid;
  v_impersonator_id uuid;
  v_cid uuid;
  v_res_id uuid;
  v_before jsonb := null;
  v_after jsonb := null;
  v_summary jsonb;
begin
  v_req_id := app.current_request_id();
  v_actor_id := app.current_actor_id();
  v_impersonator_id := nullif(current_setting('app.impersonator_id', true), '')::uuid;

  if tg_op = 'INSERT' then
    v_cid := new.company_id;
    v_res_id := new.id;
    v_after := app.redact_audit_jsonb(to_jsonb(new));
  elsif tg_op = 'UPDATE' then
    v_cid := new.company_id;
    v_res_id := new.id;
    v_before := app.redact_audit_jsonb(to_jsonb(old));
    v_after := app.redact_audit_jsonb(to_jsonb(new));
  elsif tg_op = 'DELETE' then
    v_cid := old.company_id;
    v_res_id := old.id;
    v_before := app.redact_audit_jsonb(to_jsonb(old));
  end if;

  if v_req_id is null then
    v_req_id := app.uuidv7();
  end if;

  v_summary := jsonb_build_object(
    'table', tg_table_name,
    'op', tg_op,
    'before', v_before,
    'after', v_after
  );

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
    v_cid,
    v_actor_id,
    v_impersonator_id,
    tg_op,
    tg_table_name,
    v_res_id,
    v_req_id,
    clock_timestamp(),
    v_summary
  );

  return coalesce(new, old);
end; $$;

-- 3. begin_request 재정의: 권한 범위(COMPANY/BRANCH/ORG)에 따른 지점 격리
create or replace function app.begin_request(
  p_user_id uuid,
  p_company_id uuid,
  p_branch_id uuid default null
) returns uuid
language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
declare
  v_member_id uuid;
  v_req_id uuid;
  v_company_wide boolean := false;
  v_allowed_branch_ids uuid[] := '{}'::uuid[];
begin
  -- 사용자-회사 소속(멤버십 테이블, 활성 상태) 확인
  select m.id into v_member_id
  from app.member m
  join app.membership ms on ms.member_id = m.id and ms.company_id = p_company_id
  where m.company_id = p_company_id
    and (m.id = p_user_id or m.auth_user_id = p_user_id)
    and m.status = 'ACTIVE'
    and ms.status = 'ACTIVE'
    and ms.valid_from <= current_date
    and (ms.valid_to is null or ms.valid_to >= current_date)
  limit 1;

  if v_member_id is null then
    raise exception '활성 사용자-회사 소속(멤버십)이 존재하지 않습니다: user %, company %', p_user_id, p_company_id;
  end if;

  -- 지점이 제공된 경우 유효성 검증
  if p_branch_id is not null then
    if not exists (select 1 from app.branch where id = p_branch_id and company_id = p_company_id and status = 'ACTIVE') then
      raise exception '유효하지 않거나 비활성 지점입니다: branch %, company %', p_branch_id, p_company_id;
    end if;
  end if;

  -- 활성 permission_grant(valid_from/valid_to) 기준으로 COMPANY 범위가 하나라도 있는지 확인
  select exists (
    select 1
    from app.permission_grant
    where company_id = p_company_id
      and member_id = v_member_id
      and cancelled_at is null
      and valid_from <= clock_timestamp()
      and (valid_to is null or valid_to > clock_timestamp())
      and scope_type = 'COMPANY'
  ) into v_company_wide;

  if v_company_wide then
    -- COMPANY 범위 권한자는 전 지점에 접근 가능
    v_allowed_branch_ids := '{}'::uuid[];
  else
    -- BRANCH 범위 scope_id 집합 및 ORG 범위의 소속 지점 집합
    select coalesce(array_agg(distinct b_id), '{}'::uuid[]) into v_allowed_branch_ids
    from (
      select scope_id as b_id
      from app.permission_grant
      where company_id = p_company_id
        and member_id = v_member_id
        and cancelled_at is null
        and valid_from <= clock_timestamp()
        and (valid_to is null or valid_to > clock_timestamp())
        and scope_type = 'BRANCH'
        and scope_id is not null
      union
      select ou.branch_id as b_id
      from app.permission_grant pg
      join app.org_unit ou on ou.id = pg.scope_id and ou.company_id = p_company_id
      where pg.company_id = p_company_id
        and pg.member_id = v_member_id
        and pg.cancelled_at is null
        and pg.valid_from <= clock_timestamp()
        and (pg.valid_to is null or pg.valid_to > clock_timestamp())
        and pg.scope_type = 'ORG'
        and ou.branch_id is not null
    ) b;

    -- 헤더 지점이 오면 allowed 안에 있어야 함
    if p_branch_id is not null then
      if not (p_branch_id = any(v_allowed_branch_ids)) then
        raise exception '해당 지점에 대한 접근 권한이 없습니다: branch %, member %', p_branch_id, v_member_id;
      end if;
    end if;
  end if;

  -- 요청 행 기록
  v_req_id := app.uuidv7();
  insert into app.request_context (id, company_id, user_id, branch_id)
  values (v_req_id, p_company_id, v_member_id, p_branch_id);

  -- 트랜잭션 로컬 설정 (is_local = true)
  perform set_config('app.company_id', p_company_id::text, true);
  perform set_config('app.actor_id', v_member_id::text, true);
  perform set_config('app.request_id', v_req_id::text, true);
  perform set_config('app.ctx_verified', 'true', true);
  if p_branch_id is not null then
    perform set_config('app.branch_id', p_branch_id::text, true);
    perform set_config('app.allowed_branch_ids', ('{' || p_branch_id::text || '}'), true);
    perform set_config('app.company_wide', 'false', true);
  else
    perform set_config('app.branch_id', '', true);
    if v_company_wide then
      perform set_config('app.company_wide', 'true', true);
      perform set_config('app.allowed_branch_ids', '{}', true);
    else
      perform set_config('app.company_wide', 'false', true);
      perform set_config('app.allowed_branch_ids', v_allowed_branch_ids::text, true);
    end if;
  end if;

  return v_req_id;
end; $$;

-- 4. 권한 및 보안 설정 고정 (0030 hardening 규격 유지)
revoke execute on function app.begin_request(uuid, uuid, uuid) from public;
grant execute on function app.begin_request(uuid, uuid, uuid) to cobil_app;

revoke execute on function app.record_audit_event() from public;
grant execute on function app.record_audit_event() to cobil_app;

revoke execute on function app.redact_audit_jsonb(jsonb) from public;
grant execute on function app.redact_audit_jsonb(jsonb) to cobil_app;
