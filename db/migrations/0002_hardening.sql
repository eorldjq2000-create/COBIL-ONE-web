-- ==============================================================================
-- 0002_hardening.sql: 코덱스 적대 검수 보완 (치명 3, 높음 7)
-- ==============================================================================

-- 1. 함수 실행 권한 회수 및 cobil_app 대상 명시적 부여
revoke execute on all functions in schema app, public from public;
alter default privileges in schema app revoke execute on routines from public;
alter default privileges in schema public revoke execute on routines from public;

grant execute on function app.uuidv7() to cobil_app;
grant execute on function app.begin_request(uuid, uuid, uuid) to cobil_app;
grant execute on function app.begin_impersonation(uuid) to cobil_app;
grant execute on function app.current_company_id() to cobil_app;
grant execute on function app.current_actor_id() to cobil_app;
grant execute on function app.current_request_id() to cobil_app;
grant execute on function app.current_allowed_branch_ids() to cobil_app;
grant execute on function app.current_company_wide() to cobil_app;
grant execute on function app.can(uuid, text, jsonb) to cobil_app;
grant execute on function app.manage_membership(text, uuid, uuid, uuid, text, date, date, uuid) to cobil_app;
grant execute on function app.manage_permission(text, uuid, uuid, text, text, text, uuid, uuid) to cobil_app;
grant execute on function app.manage_company_setting(text, uuid, text, jsonb, uuid) to cobil_app;

-- 2. app.can() 권한 검사 함수 강화 (와일드카드 및 관리 권한 정합)
create or replace function app.can(actor uuid, action_name text, resource jsonb)
returns boolean language sql stable security definer set search_path = app, pg_temp as $$
  select actor is not null
     and actor = app.current_actor_id()
     and exists (
       select 1 from app.permission_grant g
       where g.company_id = app.current_company_id() and g.member_id = actor
         and (
           g.action = '*'
           or g.action = 'admin'
           or g.action = action_name
           or (g.action = 'manage' and action_name in ('manage', 'read', 'write', 'create', 'update', 'delete', 'grant', 'revoke', 'set', 'cancel'))
         )
         and (
           g.resource_type = '*'
           or g.resource_type = coalesce(resource->>'type', '')
           or coalesce(resource->>'type', '') = ''
         )
         and g.valid_from <= clock_timestamp() and (g.valid_to is null or g.valid_to > clock_timestamp())
         and g.cancelled_at is null
         and (
           g.scope_type = 'COMPANY'
           or (g.scope_type = 'BRANCH' and g.scope_id = (resource->>'branch_id')::uuid)
           or (g.scope_type = 'ORG' and g.scope_id = (resource->>'org_unit_id')::uuid)
           or (g.scope_type = 'SELF' and actor = (resource->>'owner_id')::uuid)
         )
     );
$$;

-- 3. 관리 함수 컨텍스트 및 관리 권한 검사 강제 (manage_membership, manage_permission, manage_company_setting)
create or replace function app.manage_membership(
  p_action text,
  p_member_id uuid,
  p_company_id uuid,
  p_org_unit_id uuid default null,
  p_status text default 'ACTIVE',
  p_valid_from date default current_date,
  p_valid_to date default null,
  p_membership_id uuid default null
) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_id uuid;
  v_cur_cid uuid;
  v_cur_actor uuid;
begin
  v_cur_cid := app.current_company_id();
  v_cur_actor := app.current_actor_id();

  if v_cur_cid is null or v_cur_actor is null or v_cur_cid != p_company_id then
    raise exception '요청 컨텍스트가 없거나 회사가 일치하지 않습니다 (company: %, context: %)', p_company_id, v_cur_cid;
  end if;

  if not app.can(v_cur_actor, 'manage', jsonb_build_object('type', 'membership'))
     and not app.can(v_cur_actor, 'admin', jsonb_build_object('type', 'membership'))
     and not app.can(v_cur_actor, '*', jsonb_build_object('type', 'membership')) then
    raise exception '멤버십 관리 권한이 없습니다 (actor: %, company: %)', v_cur_actor, p_company_id;
  end if;

  if p_action = 'CREATE' then
    v_id := coalesce(p_membership_id, app.uuidv7());
    insert into app.membership (id, company_id, member_id, org_unit_id, valid_from, valid_to, status)
    values (v_id, p_company_id, p_member_id, p_org_unit_id, p_valid_from, p_valid_to, p_status);
    return v_id;
  elsif p_action = 'UPDATE' then
    update app.membership
    set status = p_status,
        valid_to = p_valid_to,
        org_unit_id = coalesce(p_org_unit_id, org_unit_id),
        updated_at = clock_timestamp()
    where id = p_membership_id and company_id = p_company_id;
    return p_membership_id;
  else
    raise exception '지원하지 않는 멤버십 관리 액션입니다: %', p_action;
  end if;
end; $$;

create or replace function app.manage_permission(
  p_action text,
  p_company_id uuid,
  p_member_id uuid,
  p_action_name text,
  p_resource_type text,
  p_scope_type text,
  p_scope_id uuid default null,
  p_grant_id uuid default null
) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_id uuid;
  v_cur_cid uuid;
  v_cur_actor uuid;
begin
  v_cur_cid := app.current_company_id();
  v_cur_actor := app.current_actor_id();

  if v_cur_cid is null or v_cur_actor is null or v_cur_cid != p_company_id then
    raise exception '요청 컨텍스트가 없거나 회사가 일치하지 않습니다 (company: %, context: %)', p_company_id, v_cur_cid;
  end if;

  if not app.can(v_cur_actor, 'manage', jsonb_build_object('type', 'permission'))
     and not app.can(v_cur_actor, 'admin', jsonb_build_object('type', 'permission'))
     and not app.can(v_cur_actor, '*', jsonb_build_object('type', 'permission')) then
    raise exception '권한 관리 권한이 없습니다 (actor: %, company: %)', v_cur_actor, p_company_id;
  end if;

  if p_action = 'GRANT' then
    v_id := coalesce(p_grant_id, app.uuidv7());
    insert into app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from)
    values (v_id, p_company_id, p_member_id, p_action_name, p_resource_type, p_scope_type, p_scope_id, clock_timestamp());
    return v_id;
  elsif p_action = 'REVOKE' then
    update app.permission_grant
    set cancelled_at = clock_timestamp(),
        valid_to = clock_timestamp()
    where id = p_grant_id and company_id = p_company_id;
    return p_grant_id;
  else
    raise exception '지원하지 않는 권한 관리 액션입니다: %', p_action;
  end if;
end; $$;

create or replace function app.manage_company_setting(
  p_action text,
  p_company_id uuid,
  p_setting_key text,
  p_value jsonb,
  p_setting_id uuid default null
) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_id uuid;
  v_cur_cid uuid;
  v_cur_actor uuid;
begin
  v_cur_cid := app.current_company_id();
  v_cur_actor := app.current_actor_id();

  if v_cur_cid is null or v_cur_actor is null or v_cur_cid != p_company_id then
    raise exception '요청 컨텍스트가 없거나 회사가 일치하지 않습니다 (company: %, context: %)', p_company_id, v_cur_cid;
  end if;

  if not app.can(v_cur_actor, 'manage', jsonb_build_object('type', 'company_setting'))
     and not app.can(v_cur_actor, 'admin', jsonb_build_object('type', 'company_setting'))
     and not app.can(v_cur_actor, '*', jsonb_build_object('type', 'company_setting')) then
    raise exception '회사 설정 관리 권한이 없습니다 (actor: %, company: %)', v_cur_actor, p_company_id;
  end if;

  if p_action = 'SET' then
    v_id := coalesce(p_setting_id, app.uuidv7());
    insert into app.company_setting (id, company_id, setting_key, value, effective_from)
    values (v_id, p_company_id, p_setting_key, p_value, clock_timestamp());
    return v_id;
  elsif p_action = 'CANCEL' then
    update app.company_setting
    set cancelled_at = clock_timestamp(),
        effective_to = clock_timestamp()
    where id = p_setting_id and company_id = p_company_id;
    return p_setting_id;
  else
    raise exception '지원하지 않는 설정 관리 액션입니다: %', p_action;
  end if;
end; $$;


-- 4. begin_impersonation 컬럼 매핑 수정 (target_member_id -> user_id, actor_id -> impersonator_id)
create or replace function app.begin_impersonation(p_session_id uuid) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_sess record;
  v_req_id uuid;
  v_target_user_id uuid;
begin
  select s.* into v_sess
  from app.impersonation_session s
  where s.id = p_session_id
    and s.status = 'ACTIVE'
    and s.expires_at > clock_timestamp();

  if v_sess is null then
    raise exception '유효하지 않거나 만료된 대리접속 세션입니다: %', p_session_id;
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

  return v_req_id;
end; $$;
