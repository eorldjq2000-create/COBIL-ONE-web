create or replace function app.record_access(p_access_type text, p_resource_type text, p_resource_id uuid)
returns void
language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
begin
  if p_access_type not in ('READ', 'LIST', 'DOWNLOAD') then
    raise exception 'invalid access_type %', p_access_type using errcode = '22023';
  end if;
  if app.current_company_id() is null then
    raise exception 'no request context' using errcode = '42501';
  end if;
  insert into app.access_log (company_id, branch_id, actor_id, impersonator_id, access_type, resource_type, resource_id, request_id)
  values (
    app.current_company_id(),
    nullif(current_setting('app.branch_id', true), '')::uuid,
    app.current_actor_id(),
    nullif(current_setting('app.impersonator_id', true), '')::uuid,
    p_access_type, p_resource_type, p_resource_id,
    coalesce(app.current_request_id()::text, app.uuidv7()::text)
  );
end $$;
revoke all on function app.record_access(text, text, uuid) from public;
grant execute on function app.record_access(text, text, uuid) to cobil_app;
