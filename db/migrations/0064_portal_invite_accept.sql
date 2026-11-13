create function app.accept_portal_invite(p_token_hash bytea, p_auth_user_id uuid)
returns jsonb
language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
declare
  v_inv record;
  v_pid uuid;
begin
  if p_auth_user_id is null or p_token_hash is null then
    return jsonb_build_object('ok', false, 'error', 'INVALID_INVITE');
  end if;
  select id, company_id, party_id, expires_at, status into v_inv
    from app.portal_invite where token_hash = p_token_hash
    order by created_at limit 1 for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'INVALID_INVITE');
  end if;
  if v_inv.status <> 'PENDING' then
    if v_inv.status = 'ACCEPTED' then
      select id into v_pid from app.portal_principal
        where company_id = v_inv.company_id and auth_user_id = p_auth_user_id
          and party_id = v_inv.party_id and status = 'ACTIVE';
      if found then
        return jsonb_build_object('ok', false, 'error', 'INVITE_ALREADY_USED',
          'company_id', v_inv.company_id, 'principal_id', v_pid);
      end if;
    end if;
    return jsonb_build_object('ok', false, 'error', 'INVITE_ALREADY_USED');
  end if;
  if v_inv.expires_at < clock_timestamp() then
    update app.portal_invite set status = 'EXPIRED' where id = v_inv.id;
    return jsonb_build_object('ok', false, 'error', 'INVITE_EXPIRED');
  end if;
  update app.portal_invite set status = 'ACCEPTED' where id = v_inv.id;
  insert into app.portal_principal (company_id, party_id, auth_user_id, status)
    values (v_inv.company_id, v_inv.party_id, p_auth_user_id, 'ACTIVE')
    on conflict (company_id, auth_user_id)
    do update set party_id = excluded.party_id, status = 'ACTIVE'
    returning id into v_pid;
  return jsonb_build_object('ok', true, 'principal_id', v_pid,
    'company_id', v_inv.company_id, 'party_id', v_inv.party_id);
end; $$;

revoke all on function app.accept_portal_invite(bytea, uuid) from public;
grant execute on function app.accept_portal_invite(bytea, uuid) to cobil_app;
