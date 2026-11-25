-- 0081_local_v1_security_fixes.sql
-- Security hardening for local-v1:
-- 1. Fix app.begin_request company_wide privilege escalation
-- 2. Fix app.accept_invite & app.join_company + membership uniqueness
-- 3. Lock down SECURITY DEFINER worker/seed/count functions
-- 4. Revoke overly broad DML privileges from cobil_app
-- 5. Safe default read-only permission grant helper for new invitees (#17)

-- 1. app.begin_request: only grant app.company_wide='true' for */* or branch-wide grants
create or replace function app.begin_request(
  p_user_id uuid,
  p_company_id uuid,
  p_branch_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, app, pg_temp
as $$
declare
  v_member_id uuid;
  v_req_id uuid;
  v_company_wide boolean := false;
  v_allowed_branch_ids uuid[] := '{}'::uuid[];
begin
  select m.id into v_member_id
  from app.member m
  join app.company c on c.id = m.company_id
  join app.membership ms on ms.member_id = m.id and ms.company_id = p_company_id
  where m.company_id = p_company_id
    and c.status = 'ACTIVE'
    and c.cancelled_at is null
    and (m.id = p_user_id or m.auth_user_id = p_user_id)
    and m.status = 'ACTIVE'
    and m.cancelled_at is null
    and ms.status = 'ACTIVE'
    and ms.cancelled_at is null
    and ms.valid_from <= current_date
    and (ms.valid_to is null or ms.valid_to >= current_date)
  limit 1;

  if v_member_id is null then
    raise exception '활성 사용자-회사 소속(멤버십)이 존재하지 않습니다' using errcode = '42501';
  end if;

  if p_branch_id is not null then
    if not exists (
      select 1 from app.branch
      where id = p_branch_id and company_id = p_company_id and status = 'ACTIVE' and cancelled_at is null
    ) then
      raise exception '유효하지 않거나 비활성 지점입니다' using errcode = '42501';
    end if;
  end if;

  select exists (
    select 1
    from app.permission_grant
    where company_id = p_company_id
      and member_id = v_member_id
      and cancelled_at is null
      and valid_from <= clock_timestamp()
      and (valid_to is null or valid_to > clock_timestamp())
      and scope_type = 'COMPANY'
      and (
        (action in ('*', 'admin') and resource_type = '*')
        or (resource_type = 'branch' and action in ('*', 'admin', 'manage', 'read'))
      )
  ) into v_company_wide;

  if v_company_wide then
    v_allowed_branch_ids := '{}'::uuid[];
  else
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

    if p_branch_id is not null then
      if not (p_branch_id = any(v_allowed_branch_ids)) then
        raise exception '해당 지점에 대한 접근 권한이 없습니다' using errcode = '42501';
      end if;
    end if;
  end if;

  v_req_id := app.uuidv7();
  insert into app.request_context (id, company_id, user_id, branch_id)
  values (v_req_id, p_company_id, v_member_id, p_branch_id);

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

revoke all on function app.begin_request(uuid, uuid, uuid) from public;
grant execute on function app.begin_request(uuid, uuid, uuid) to cobil_app;

-- 2. Prevent duplicate active/suspended memberships for the same (company_id, member_id)
create unique index if not exists uq_membership_company_member_active
  on app.membership (company_id, member_id)
  where cancelled_at is null and status in ('ACTIVE', 'SUSPENDED', 'INVITED');

-- Fix app.accept_invite: require active company, reject suspended/cancelled members & existing active/suspended memberships
create or replace function app.accept_invite(
  p_token_hash bytea, p_auth_user_id uuid, p_email text, p_display_name text
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, app, pg_temp
as $$
declare
  v_invite app.member_invite%rowtype;
  v_existing_member record;
  v_member_id uuid;
  v_membership_id uuid;
  v_name text := btrim(p_display_name);
begin
  select * into v_invite from app.member_invite where token_hash = p_token_hash for update;
  if not found or v_invite.status <> 'PENDING' or v_invite.expires_at <= clock_timestamp()
     or v_invite.email_lower is distinct from lower(p_email)
     or v_invite.accepted_at is not null or v_invite.revoked_at is not null
     or p_auth_user_id is null or v_name is null or char_length(v_name) not between 1 and 100 then
    return jsonb_build_object('ok', false, 'error', 'INVITE_INVALID');
  end if;

  if not exists (
    select 1 from app.company
    where id = v_invite.company_id and status = 'ACTIVE' and cancelled_at is null
  ) then
    return jsonb_build_object('ok', false, 'error', 'INVITE_INVALID');
  end if;

  select id, status, cancelled_at into v_existing_member
  from app.member
  where company_id = v_invite.company_id and auth_user_id = p_auth_user_id
  for update;

  if found then
    if v_existing_member.status <> 'ACTIVE' or v_existing_member.cancelled_at is not null then
      return jsonb_build_object('ok', false, 'error', 'INVITE_INVALID');
    end if;
    v_member_id := v_existing_member.id;
  else
    insert into app.member(company_id, auth_user_id, display_name, status)
      values (v_invite.company_id, p_auth_user_id, v_name, 'ACTIVE')
      on conflict (company_id, auth_user_id) do nothing returning id into v_member_id;
    if v_member_id is null then
      select id, status, cancelled_at into strict v_existing_member
      from app.member
      where company_id = v_invite.company_id and auth_user_id = p_auth_user_id
      for update;
      if v_existing_member.status <> 'ACTIVE' or v_existing_member.cancelled_at is not null then
        return jsonb_build_object('ok', false, 'error', 'INVITE_INVALID');
      end if;
      v_member_id := v_existing_member.id;
    end if;
  end if;

  if exists (
    select 1 from app.membership
    where company_id = v_invite.company_id
      and member_id = v_member_id
      and cancelled_at is null
      and status in ('ACTIVE', 'SUSPENDED', 'INVITED')
  ) then
    return jsonb_build_object('ok', false, 'error', 'INVITE_INVALID');
  end if;

  insert into app.membership(company_id, member_id, org_unit_id, valid_from, status)
    values (v_invite.company_id, v_member_id, v_invite.org_unit_id,
      (clock_timestamp() at time zone 'Asia/Seoul')::date, 'ACTIVE')
    returning id into v_membership_id;

  update app.member_invite set status = 'ACCEPTED', accepted_at = clock_timestamp(),
    accepted_member_id = v_member_id where id = v_invite.id;

  return jsonb_build_object('ok', true, 'company_id', v_invite.company_id,
    'member_id', v_member_id, 'membership_id', v_membership_id);
end; $$;

revoke all on function app.accept_invite(bytea, uuid, text, text) from public;
grant execute on function app.accept_invite(bytea, uuid, text, text) to cobil_app;

-- Fix app.join_company: require active non-cancelled company and block suspended/existing memberships
create or replace function app.join_company(
  p_actor uuid, p_key uuid, p_request_hash bytea, p_token_hash bytea,
  p_email text, p_display_name text, p_company_code text, p_marketing boolean
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, app, pg_temp
as $$
declare
  v_previous app.onboarding_request%rowtype;
  v_invite app.member_invite%rowtype;
  v_result jsonb;
begin
  if p_actor is null or p_key is null or p_request_hash is null or octet_length(p_request_hash)<>32
    or p_token_hash is null or octet_length(p_token_hash)<>32 or p_marketing is null then
    raise exception using errcode='22023', message='INVALID_ONBOARDING_INPUT';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text, 0));
  select * into v_previous from app.onboarding_request where actor_id=p_actor and request_key=p_key;
  if found then
    if v_previous.operation<>'JOIN' or v_previous.request_hash is distinct from p_request_hash then
      raise exception using errcode='23505', message='ONBOARDING_CONFLICT';
    end if;
    return v_previous.result;
  end if;
  select * into v_invite from app.member_invite where token_hash=p_token_hash for update;
  if not found or v_invite.status<>'PENDING' or v_invite.expires_at<=clock_timestamp()
    or v_invite.email_lower is distinct from lower(p_email) or v_invite.revoked_at is not null
    or not exists (select 1 from app.company where id=v_invite.company_id and status='ACTIVE' and cancelled_at is null)
    or (p_company_code is not null and not exists (select 1 from app.company
      where id=v_invite.company_id and upper(company_code)=upper(p_company_code) and status='ACTIVE' and cancelled_at is null))
    or exists (select 1 from app.member where company_id=v_invite.company_id and auth_user_id=p_actor
      and (status<>'ACTIVE' or cancelled_at is not null))
    or exists (
      select 1 from app.member m
      join app.membership ms on ms.company_id = m.company_id and ms.member_id = m.id
      where m.company_id = v_invite.company_id
        and m.auth_user_id = p_actor
        and ms.cancelled_at is null
        and ms.status in ('ACTIVE', 'SUSPENDED', 'INVITED')
    ) then
    return jsonb_build_object('ok',false,'error','INVITE_INVALID');
  end if;
  v_result := app.accept_invite(p_token_hash,p_actor,p_email,p_display_name);
  if not (v_result->>'ok')::boolean then return v_result; end if;
  insert into app.onboarding_request(actor_id,request_key,operation,request_hash,result)
    values(p_actor,p_key,'JOIN',p_request_hash,v_result);
  insert into app.audit_event(company_id,actor_id,action,resource_type,resource_id,request_id,diff_summary)
    values(v_invite.company_id,(v_result->>'member_id')::uuid,'ONBOARDING_JOIN','membership',
      (v_result->>'membership_id')::uuid,p_key::text,
      jsonb_build_object('agree_terms',true,'agree_privacy',true,'agree_marketing',p_marketing));
  return v_result;
end; $$;

revoke all on function app.join_company(uuid,uuid,bytea,bytea,text,text,text,boolean) from public;
grant execute on function app.join_company(uuid,uuid,bytea,bytea,text,text,text,boolean) to cobil_app;

-- 3. Lock down SECURITY DEFINER worker/seed functions from cobil_app
revoke all on function app.claim_realtime_signals(integer) from public, cobil_app;
grant execute on function app.claim_realtime_signals(integer) to cobil_admin;

revoke all on function app.complete_realtime_signal(uuid, uuid, boolean) from public, cobil_app;
grant execute on function app.complete_realtime_signal(uuid, uuid, boolean) to cobil_admin;

revoke all on function app.store_exchange_rates(date, jsonb, text) from public, cobil_app;
grant execute on function app.store_exchange_rates(date, jsonb, text) to cobil_admin;

revoke all on function app.claim_module_activation_events(integer) from public, cobil_app;
grant execute on function app.claim_module_activation_events(integer) to cobil_admin;

revoke all on function app.seed_retention_defaults(uuid) from public, cobil_app;
grant execute on function app.seed_retention_defaults(uuid) to cobil_admin;

-- Enforce request context, company match, and app schema scope inside app.count_references
create or replace function app.count_references(p_table regclass, p_company_id uuid, p_id uuid)
returns bigint
language plpgsql
security definer
set search_path = pg_catalog, app, pg_temp
as $$
declare
  r record;
  v_total bigint := 0;
  v_count bigint;
  v_sql text;
  v_child_col text;
  v_has_company boolean;
  i int;
begin
  if current_user = 'cobil_app' then
    if app.current_company_id() is null
       or app.current_actor_id() is null
       or app.current_request_id() is null
       or app.current_company_id() is distinct from p_company_id then
      raise exception using errcode = '42501', message = 'COUNT_REFERENCES_CONTEXT_REQUIRED';
    end if;
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_class pc
    join pg_catalog.pg_namespace pn on pn.oid = pc.relnamespace
    where pc.oid = p_table and pn.nspname = 'app'
  ) then
    raise exception using errcode = '42501', message = 'COUNT_REFERENCES_INVALID_TABLE';
  end if;

  for r in
    select
      c.conrelid,
      n.nspname as schema_name,
      cls.relname as table_name,
      c.conkey,
      c.confkey
    from pg_catalog.pg_constraint c
    join pg_catalog.pg_class cls on cls.oid = c.conrelid
    join pg_catalog.pg_namespace n on n.oid = cls.relnamespace
    where c.contype = 'f'
      and c.confrelid = p_table
      and n.nspname = 'app'
  loop
    v_child_col := null;
    for i in 1 .. coalesce(array_length(r.confkey, 1), 0) loop
      if exists (
        select 1 from pg_catalog.pg_attribute a
        where a.attrelid = p_table
          and a.attnum = r.confkey[i]
          and a.attname = 'id'
      ) then
        select a.attname into v_child_col
        from pg_catalog.pg_attribute a
        where a.attrelid = r.conrelid
          and a.attnum = r.conkey[i];
        exit;
      end if;
    end loop;

    if v_child_col is not null then
      select exists (
        select 1 from pg_catalog.pg_attribute a
        where a.attrelid = r.conrelid
          and a.attname = 'company_id'
          and not a.attisdropped
      ) into v_has_company;

      if v_has_company then
        v_sql := format('select count(*) from %I.%I where %I = $1 and company_id = $2',
                        r.schema_name, r.table_name, v_child_col);
        execute v_sql into v_count using p_id, p_company_id;
        v_total := v_total + coalesce(v_count, 0);
      elsif current_user <> 'cobil_app' then
        v_sql := format('select count(*) from %I.%I where %I = $1',
                        r.schema_name, r.table_name, v_child_col);
        execute v_sql into v_count using p_id;
        v_total := v_total + coalesce(v_count, 0);
      end if;
    end if;
  end loop;

  return v_total;
end; $$;

revoke all on function app.count_references(regclass, uuid, uuid) from public;
grant execute on function app.count_references(regclass, uuid, uuid) to cobil_app, cobil_admin;

-- 4. Revoke overly broad DML privileges from cobil_app
revoke insert, update, delete on app.refund from cobil_app;
revoke insert, update, delete on app.coupon_redemption from cobil_app;
revoke delete on app.leave_policy from cobil_app;

-- 5. Default read-only permission grant helper for newly accepted invitees (#17)
create or replace function app.grant_default_member_permissions(
  p_company_id uuid,
  p_member_id uuid,
  p_resource_types text[]
) returns integer
language plpgsql
security definer
set search_path = pg_catalog, app, pg_temp
as $$
declare
  v_res text;
  v_granted integer := 0;
begin
  if p_company_id is null or p_member_id is null or p_resource_types is null then
    return 0;
  end if;

  if not exists (
    select 1
    from app.company c
    join app.member m on m.company_id = c.id
    join app.membership ms on ms.company_id = c.id and ms.member_id = m.id
    where c.id = p_company_id
      and c.status = 'ACTIVE' and c.cancelled_at is null
      and m.id = p_member_id and m.status = 'ACTIVE' and m.cancelled_at is null
      and ms.status = 'ACTIVE' and ms.cancelled_at is null
  ) then
    return 0;
  end if;

  if exists (
    select 1 from app.permission_grant
    where company_id = p_company_id and member_id = p_member_id and cancelled_at is null
  ) then
    return 0;
  end if;

  foreach v_res in array p_resource_types loop
    v_res := lower(btrim(coalesce(v_res, '')));
    if v_res = '' or v_res = '*' then
      continue;
    end if;
    if v_res ~ '(hr|payroll|pay_component|withholding|year_end|insurance|severance|leave|attendance|shift_|evaluation|employee|employment_contract|resignation|candidate|application|job_posting|education|staff|member|membership|permission|company_setting|role_grade|download_log|backup|restore|impersonation|audit_event|access_log)' then
      continue;
    end if;

    insert into app.permission_grant (
      id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from
    ) values (
      app.uuidv7(), p_company_id, p_member_id, 'read', v_res, 'COMPANY', null, clock_timestamp()
    );
    v_granted := v_granted + 1;
  end loop;

  return v_granted;
end; $$;

revoke all on function app.grant_default_member_permissions(uuid, uuid, text[]) from public;
grant execute on function app.grant_default_member_permissions(uuid, uuid, text[]) to cobil_app;
