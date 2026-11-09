-- C onboarding integration. B free rights / seats and AD operator audit handoff are pending.
create table app.onboarding_request (
  actor_id uuid not null,
  request_key uuid not null,
  operation text not null check (operation in ('JOIN', 'COMPANY')),
  request_hash bytea not null check (octet_length(request_hash)=32),
  result jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (actor_id, request_key)
);
alter table app.onboarding_request enable row level security;
alter table app.onboarding_request force row level security;
revoke all on table app.onboarding_request from public, cobil_app;

-- No names, invite addresses, or raw tokens in mutation audit values.
select app.register_audit_redaction_column('member','display_name');
select app.register_audit_redaction_column('member_invite','email_lower');

create function app.join_company(
  p_actor uuid, p_key uuid, p_request_hash bytea, p_token_hash bytea,
  p_email text, p_display_name text, p_company_code text, p_marketing boolean
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, app, pg_temp as $$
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
    or not exists (select 1 from app.company where id=v_invite.company_id and status='ACTIVE')
    or (p_company_code is not null and not exists (select 1 from app.company
      where id=v_invite.company_id and upper(company_code)=upper(p_company_code)))
    or exists (select 1 from app.member where company_id=v_invite.company_id and auth_user_id=p_actor
      and (status<>'ACTIVE' or cancelled_at is not null)) then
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
end;
$$;
revoke all on function app.join_company(uuid,uuid,bytea,bytea,text,text,text,boolean) from public;
grant execute on function app.join_company(uuid,uuid,bytea,bytea,text,text,text,boolean) to cobil_app;

-- B-S REPORT_W4_B-S.md §5: released/cancelled seats do not consume the active slot.
create unique index if not exists uq_seat_assignment_active_member
  on app.seat_assignment(company_id,subscription_id,member_id)
  where cancelled_at is null and released_at is null;

create function app.create_company(
  p_actor uuid, p_key uuid, p_request_hash bytea,
  p_email text, p_company_name text, p_display_name text, p_marketing boolean
) returns jsonb language plpgsql security definer
set search_path = pg_catalog, app, pg_temp as $$
declare
  v_previous app.onboarding_request%rowtype;
  v_company_id uuid;
  v_tax_unit_id uuid;
  v_branch_id uuid;
  v_member_id uuid;
  v_membership_id uuid;
  v_billing_account_id uuid;
  v_plan_version_id uuid;
  v_subscription_id uuid;
  v_company_code text;
  v_company_name text := btrim(p_company_name);
  v_display_name text := btrim(p_display_name);
  v_result jsonb;
begin
  if p_actor is null or p_key is null or p_request_hash is null or octet_length(p_request_hash) <> 32
    or p_marketing is null or v_company_name is null or char_length(v_company_name) not between 1 and 200
    or v_display_name is null or char_length(v_display_name) not between 1 and 100 then
    raise exception using errcode = '22023', message = 'INVALID_ONBOARDING_INPUT';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_actor::text, 0));

  select * into v_previous from app.onboarding_request where actor_id = p_actor and request_key = p_key;
  if found then
    if v_previous.operation <> 'COMPANY' or v_previous.request_hash is distinct from p_request_hash then
      raise exception using errcode = '23505', message = 'ONBOARDING_CONFLICT';
    end if;
    return v_previous.result;
  end if;

  v_company_code := 'C' || upper(substring(replace(p_key::text, '-', ''), 1, 8));
  while exists (select 1 from app.company where company_code = v_company_code) loop
    v_company_code := 'C' || upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  end loop;

  insert into app.company(company_code, legal_name, status)
    values (v_company_code, v_company_name, 'ACTIVE')
    returning id into v_company_id;

  insert into app.tax_unit(company_id, code, name, business_number, status)
    values (v_company_id, 'HEAD', v_company_name, '000-00-00000', 'ACTIVE')
    returning id into v_tax_unit_id;

  insert into app.branch(company_id, tax_unit_id, code, name, status)
    values (v_company_id, v_tax_unit_id, 'MAIN', '본점', 'ACTIVE')
    returning id into v_branch_id;

  insert into app.member(company_id, auth_user_id, display_name, status)
    values (v_company_id, p_actor, v_display_name, 'ACTIVE')
    returning id into v_member_id;

  insert into app.membership(company_id, member_id, valid_from, status)
    values (v_company_id, v_member_id, (clock_timestamp() at time zone 'Asia/Seoul')::date, 'ACTIVE')
    returning id into v_membership_id;

  insert into app.permission_grant(company_id, member_id, action, resource_type, scope_type, scope_id, valid_from)
    values (v_company_id, v_member_id, '*', '*', 'COMPANY', null, clock_timestamp() - interval '1 second');

  insert into app.billing_account(company_id, status)
    values (v_company_id, 'ACTIVE')
    returning id into v_billing_account_id;

  insert into app.plan_version(company_id, plan_code, version_no, price_krw, features, valid_from)
    values (v_company_id, 'FREE', 1, 0, jsonb_build_object('maxStaff', 5, 'maxLists', 100), (clock_timestamp() at time zone 'Asia/Seoul')::date)
    returning id into v_plan_version_id;

  insert into app.subscription(company_id, billing_account_id, plan_version_id, starts_on, status)
    values (v_company_id, v_billing_account_id, v_plan_version_id, (clock_timestamp() at time zone 'Asia/Seoul')::date, 'ACTIVE')
    returning id into v_subscription_id;

  insert into app.seat_assignment(company_id, subscription_id, member_id, assigned_at)
    values (v_company_id, v_subscription_id, v_member_id, clock_timestamp());

  insert into app.audit_event(company_id, actor_id, action, resource_type, resource_id, request_id, diff_summary)
    values (v_company_id, v_member_id, 'ONBOARDING_COMPANY', 'company',
      v_company_id, p_key::text,
      jsonb_build_object('company_name', v_company_name, 'agree_terms', true, 'agree_privacy', true, 'agree_dpa', true, 'agree_marketing', p_marketing));

  v_result := jsonb_build_object(
    'ok', true,
    'company_id', v_company_id,
    'member_id', v_member_id,
    'membership_id', v_membership_id
  );

  insert into app.onboarding_request(actor_id, request_key, operation, request_hash, result)
    values (p_actor, p_key, 'COMPANY', p_request_hash, v_result);

  return v_result;
end;
$$;
revoke all on function app.create_company(uuid,uuid,bytea,text,text,text,boolean) from public;
grant execute on function app.create_company(uuid,uuid,bytea,text,text,text,boolean) to cobil_app;

-- AD-S operator audit: append-only, actor/target UUID, action code, result only.
create table if not exists app.operator_audit_event (
  id uuid primary key default app.uuidv7(),
  actor_id uuid not null,
  target_id uuid,
  action text not null,
  result text not null,
  created_at timestamptz not null default clock_timestamp()
);
alter table app.operator_audit_event enable row level security;
alter table app.operator_audit_event force row level security;
revoke all on table app.operator_audit_event from public;
grant select, insert on table app.operator_audit_event to cobil_app;
revoke update, delete, truncate on table app.operator_audit_event from public, cobil_app;
