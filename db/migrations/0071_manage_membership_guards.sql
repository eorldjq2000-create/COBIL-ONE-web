-- PGR113: 멤버십 변경 함수 안전장치 — UPDATE 는 회원 번호까지 일치해야 하고, 자기 자신·회사 대표 멤버십은 바꿀 수 없으며, 없는 행은 오류. CREATE 분기와 권한 관문은 0002 그대로.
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
    if p_membership_id is null then
      raise exception '멤버십 번호가 필요합니다 (member: %)', p_member_id;
    end if;
    if p_member_id = v_cur_actor then
      raise exception '자기 자신의 멤버십은 바꿀 수 없습니다 (member: %)', p_member_id;
    end if;
    if exists (
      select 1 from app.permission_grant
      where company_id = p_company_id and member_id = p_member_id
        and action = '*' and resource_type = '*' and cancelled_at is null
    ) then
      raise exception '회사 대표의 멤버십은 바꿀 수 없습니다 (member: %)', p_member_id;
    end if;
    update app.membership
    set status = p_status,
        valid_to = p_valid_to,
        org_unit_id = coalesce(p_org_unit_id, org_unit_id),
        updated_at = clock_timestamp()
    where id = p_membership_id and company_id = p_company_id and member_id = p_member_id;
    if not found then
      raise exception '멤버십을 찾을 수 없습니다 (membership: %, member: %)', p_membership_id, p_member_id;
    end if;
    return p_membership_id;
  else
    raise exception '지원하지 않는 멤버십 관리 액션입니다: %', p_action;
  end if;
end; $$;

grant execute on function app.manage_membership(text, uuid, uuid, uuid, text, date, date, uuid) to cobil_app;
