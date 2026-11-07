-- PGR4-I: invitation secrets are stored only as SHA-256 hashes.
create table app.member_invite (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null references app.company(id),
  email_lower text not null check (email_lower = lower(email_lower) and position('@' in email_lower) > 1),
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  org_unit_id uuid,
  invited_by uuid not null,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_member_id uuid,
  revoked_at timestamptz,
  status text not null default 'PENDING' check (status in ('PENDING','ACCEPTED','REVOKED','EXPIRED')),
  created_at timestamptz not null default clock_timestamp(),
  foreign key (company_id, org_unit_id) references app.org_unit(company_id, id),
  foreign key (company_id, invited_by) references app.member(company_id, id),
  foreign key (company_id, accepted_member_id) references app.member(company_id, id)
);
create unique index member_invite_pending_email on app.member_invite(company_id, email_lower)
  where status = 'PENDING';
alter table app.member_invite enable row level security;
alter table app.member_invite force row level security;
create policy member_invite_company_select on app.member_invite for select to cobil_app
  using (company_id = app.current_company_id());
revoke all on app.member_invite from public, cobil_app;
grant select on app.member_invite to cobil_app;

create function app.create_invite(
  p_email text, p_org_unit_id uuid, p_token_hash bytea, p_ttl_hours int
) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_company uuid := app.current_company_id();
  v_actor uuid := app.current_actor_id();
  v_email text := lower(btrim(p_email));
  v_id uuid;
begin
  if v_company is null or v_actor is null then
    raise exception using errcode = '42501', message = 'INVITE_FORBIDDEN';
  end if;
  if not app.can(v_actor, 'manage', jsonb_build_object('type', 'membership'))
     and not app.can(v_actor, 'admin', jsonb_build_object('type', 'membership'))
     and not app.can(v_actor, '*', jsonb_build_object('type', 'membership')) then
    raise exception using errcode = '42501', message = 'INVITE_FORBIDDEN';
  end if;
  if p_ttl_hours is null or p_ttl_hours not between 1 and 168
     or v_email is null or position('@' in v_email) <= 1
     or char_length(v_email) > 254 or v_email ~ '[[:space:]]'
     or p_token_hash is null or octet_length(p_token_hash) <> 32 then
    raise exception using errcode = '22023', message = 'INVITE_INPUT_INVALID';
  end if;
  if p_org_unit_id is not null and not exists (
    select 1 from app.org_unit where id = p_org_unit_id and company_id = v_company
  ) then
    raise exception using errcode = '22023', message = 'INVITE_INPUT_INVALID';
  end if;
  insert into app.member_invite(company_id, email_lower, token_hash, org_unit_id, invited_by, expires_at)
  values (v_company, v_email, p_token_hash, p_org_unit_id, v_actor,
    clock_timestamp() + make_interval(hours => p_ttl_hours)) returning id into v_id;
  return v_id;
end; $$;

create function app.revoke_invite(p_invite_id uuid) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_company uuid := app.current_company_id();
  v_actor uuid := app.current_actor_id();
  v_invite app.member_invite%rowtype;
begin
  if v_company is null or v_actor is null then
    raise exception using errcode = '42501', message = 'INVITE_FORBIDDEN';
  end if;
  if not app.can(v_actor, 'manage', jsonb_build_object('type', 'membership'))
     and not app.can(v_actor, 'admin', jsonb_build_object('type', 'membership'))
     and not app.can(v_actor, '*', jsonb_build_object('type', 'membership')) then
    raise exception using errcode = '42501', message = 'INVITE_FORBIDDEN';
  end if;
  select * into v_invite from app.member_invite
    where id = p_invite_id and company_id = v_company for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'INVITE_NOT_FOUND';
  end if;
  if v_invite.status <> 'PENDING' then
    raise exception using errcode = '23514', message = 'INVITE_NOT_PENDING';
  end if;
  update app.member_invite set status = 'REVOKED', revoked_at = clock_timestamp()
    where id = v_invite.id;
end; $$;

create function app.accept_invite(
  p_token_hash bytea, p_auth_user_id uuid, p_email text, p_display_name text
) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_invite app.member_invite%rowtype;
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
  insert into app.member(company_id, auth_user_id, display_name, status)
    values (v_invite.company_id, p_auth_user_id, v_name, 'ACTIVE')
    on conflict (company_id, auth_user_id) do nothing returning id into v_member_id;
  if v_member_id is null then
    select id into strict v_member_id from app.member
      where company_id = v_invite.company_id and auth_user_id = p_auth_user_id for key share;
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

revoke all on function app.create_invite(text, uuid, bytea, int) from public;
revoke all on function app.revoke_invite(uuid) from public;
revoke all on function app.accept_invite(bytea, uuid, text, text) from public;
grant execute on function app.create_invite(text, uuid, bytea, int) to cobil_app;
grant execute on function app.revoke_invite(uuid) to cobil_app;
grant execute on function app.accept_invite(bytea, uuid, text, text) to cobil_app;
