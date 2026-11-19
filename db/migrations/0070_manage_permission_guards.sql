-- PGR110: 권한 부여·회수 함수 안전장치 — 대표(admin 이상)만 권한 관리, 대표 권한 부여·회수 금지, 자기 자신 금지, 행위 소문자, 회수 시 행 값 일치. 운영 DB 기존 행은 검사하지 않는다(NOT VALID).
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

  if not app.can(v_cur_actor, 'admin', jsonb_build_object('type', 'permission')) then
    raise exception '권한 관리 권한이 없습니다 (actor: %, company: %)', v_cur_actor, p_company_id;
  end if;

  if p_member_id = v_cur_actor then
    raise exception '자기 자신의 권한은 바꿀 수 없습니다 (member: %)', p_member_id;
  end if;

  if p_action_name is null or p_action_name != lower(p_action_name) then
    raise exception '행위 이름은 소문자여야 합니다: %', p_action_name;
  end if;

  if p_action = 'GRANT' then
    if p_action_name in ('*', 'admin') or p_resource_type = '*' then
      raise exception '대표 권한은 이 함수로 줄 수 없습니다 (action: %, resource: %)', p_action_name, p_resource_type;
    end if;
    v_id := coalesce(p_grant_id, app.uuidv7());
    insert into app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from)
    values (v_id, p_company_id, p_member_id, p_action_name, p_resource_type, p_scope_type, p_scope_id, clock_timestamp());
    return v_id;
  elsif p_action = 'REVOKE' then
    if exists (
      select 1 from app.permission_grant
      where id = p_grant_id and company_id = p_company_id and member_id = p_member_id
        and action = '*' and resource_type = '*'
    ) then
      raise exception '회사 대표 권한은 회수할 수 없습니다 (grant: %)', p_grant_id;
    end if;
    update app.permission_grant
    set cancelled_at = clock_timestamp(),
        cancelled_by = v_cur_actor,
        cancel_reason = '권한 회수',
        valid_to = clock_timestamp()
    where id = p_grant_id
      and company_id = p_company_id
      and member_id = p_member_id
      and action = p_action_name
      and resource_type = p_resource_type
      and cancelled_at is null;
    if not found then
      raise exception '회수할 권한이 없습니다 (grant: %, member: %)', p_grant_id, p_member_id;
    end if;
    return p_grant_id;
  else
    raise exception '지원하지 않는 권한 관리 액션입니다: %', p_action;
  end if;
end; $$;

grant execute on function app.manage_permission(text, uuid, uuid, text, text, text, uuid, uuid) to cobil_app;

alter table app.permission_grant add constraint permission_grant_action_lower check (action = lower(action)) not valid;
