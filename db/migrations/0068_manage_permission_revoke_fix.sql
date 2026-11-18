-- PGR104: manage_permission REVOKE 가 _record_template 검사 제약(취소자·사유)을 어겨 항상 실패하던 것과 member_id 미검사를 고친다.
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
        cancelled_by = v_cur_actor,
        cancel_reason = '권한 회수',
        valid_to = clock_timestamp()
    where id = p_grant_id
      and company_id = p_company_id
      and member_id = p_member_id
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
