create function app.portal_begin_request(
  p_auth_user_id uuid,
  p_principal_id uuid default null,
  p_company_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
declare
  v_row record;
  v_req_id uuid;
begin
  if p_auth_user_id is null or not exists (
    select 1 from app.portal_principal pp
    join app.party p on p.id = pp.party_id and p.company_id = pp.company_id
    join app.company c on c.id = pp.company_id
    where pp.auth_user_id = p_auth_user_id
  ) then
    raise exception 'PORTAL_NO_PRINCIPAL' using errcode = '42501';
  end if;

  if p_principal_id is not null and not exists (
    select 1 from app.portal_principal pp
    join app.party p on p.id = pp.party_id and p.company_id = pp.company_id
    join app.company c on c.id = pp.company_id
    where pp.auth_user_id = p_auth_user_id and pp.id = p_principal_id
  ) then
    raise exception 'PORTAL_PRINCIPAL_FORBIDDEN' using errcode = '42501';
  end if;

  select pp.id as principal_id, pp.company_id, pp.party_id, pp.auth_user_id, pp.status,
         p.legal_name as party_name, c.legal_name as company_name
    into v_row
  from app.portal_principal pp
  join app.party p on p.id = pp.party_id and p.company_id = pp.company_id
  join app.company c on c.id = pp.company_id
  where pp.auth_user_id = p_auth_user_id
    and pp.status = 'ACTIVE'
    and (p_principal_id is null or pp.id = p_principal_id)
    and (
      p_principal_id is not null or p_company_id is null
      or pp.company_id = p_company_id
      or not exists (
        select 1 from app.portal_principal q
        join app.party qp on qp.id = q.party_id and qp.company_id = q.company_id
        join app.company qc on qc.id = q.company_id
        where q.auth_user_id = p_auth_user_id and q.company_id = p_company_id
      )
    )
  order by pp.created_at, pp.id
  limit 1;

  if not found then
    raise exception 'PORTAL_PRINCIPAL_INACTIVE' using errcode = '42501';
  end if;

  v_req_id := app.uuidv7();
  insert into app.request_context (id, company_id, user_id, branch_id)
  values (v_req_id, v_row.company_id, v_row.principal_id, null);

  perform set_config('app.company_id', v_row.company_id::text, true);
  perform set_config('app.actor_id', '', true);
  perform set_config('app.request_id', v_req_id::text, true);
  perform set_config('app.ctx_verified', 'true', true);
  perform set_config('app.branch_id', '', true);
  perform set_config('app.company_wide', 'true', true);
  perform set_config('app.allowed_branch_ids', '{}', true);
  perform set_config('app.portal_principal_id', v_row.principal_id::text, true);
  perform set_config('app.portal_party_id', v_row.party_id::text, true);

  return jsonb_build_object(
    'principalId', v_row.principal_id, 'companyId', v_row.company_id,
    'partyId', v_row.party_id, 'authUserId', v_row.auth_user_id,
    'status', v_row.status, 'partyName', coalesce(v_row.party_name, ''),
    'companyName', coalesce(v_row.company_name, '')
  );
end; $$;

revoke all on function app.portal_begin_request(uuid, uuid, uuid) from public;
grant execute on function app.portal_begin_request(uuid, uuid, uuid) to cobil_app;
