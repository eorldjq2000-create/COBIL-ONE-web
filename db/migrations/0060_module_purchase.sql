-- 0060_module_purchase.sql
-- PGR65A 모듈 결제 즉시 개통·일할 계산·읽기 전용 전환

alter table app.company_feature_module
  add column if not exists access_mode text not null default 'ON' check (access_mode in ('ON', 'READ_ONLY'));

create or replace function app.apply_module_purchase(
  p_company_id uuid,
  p_subscription_id uuid,
  p_modules text[],
  p_valid_to date
) returns text[] language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
declare
  v_map jsonb := '{"core":["I","G","D"],"scm":["L","T"],"production":["N"],"sales":["S","P","U"],"finance":["F"],"hr":["H"],"approval":["A"],"qms":["Q"]}'::jsonb;
  v_links jsonb := '{"L1":["sales","scm"],"L2":["scm","finance"],"L3":["approval","sales"],"L4":["production","sales"]}'::jsonb;
  v_modules text[];
  v_valid_to timestamptz;
  v_before text[];
  v_new_links text[];
begin
  if p_company_id is null or p_subscription_id is null or p_modules is null or p_valid_to is null then
    raise exception using errcode = '22023', message = 'INVALID_MODULE_INPUT';
  end if;

  if p_company_id is distinct from app.current_company_id() then
    raise exception using errcode = '42501', message = 'COMPANY_MISMATCH';
  end if;

  v_modules := (select array_agg(distinct m order by m) from unnest(p_modules) m);
  if v_modules is null or array_length(v_modules, 1) is null or not ('core' = any(v_modules)) then
    raise exception using errcode = '22023', message = 'INVALID_MODULE_ID';
  end if;

  if exists (select 1 from unnest(v_modules) m where not (v_map ? m)) then
    raise exception using errcode = '22023', message = 'INVALID_MODULE_ID';
  end if;

  if not exists (
    select 1 from app.subscription
    where id = p_subscription_id and company_id = p_company_id and cancelled_at is null
  ) then
    raise exception using errcode = '22023', message = 'SUBSCRIPTION_NOT_FOUND';
  end if;

  v_valid_to := ((p_valid_to + 1)::timestamp at time zone 'Asia/Seoul');

  select coalesce(array_agg(distinct feature_code order by feature_code), '{}'::text[])
  into v_before
  from app.entitlement
  where company_id = p_company_id
    and cancelled_at is null
    and (v_map ? feature_code)
    and valid_from <= clock_timestamp()
    and (valid_to is null or valid_to > clock_timestamp());

  insert into app.company_feature_module (company_id, module_id, enabled, access_mode, updated_at)
  select p_company_id, w4.id, (m.key = any(v_modules)), 'ON', clock_timestamp()
  from jsonb_each(v_map) m(key, value)
  cross join lateral jsonb_array_elements_text(m.value) w4(id)
  on conflict (company_id, module_id) do update
  set enabled = excluded.enabled, access_mode = 'ON', updated_at = clock_timestamp();

  insert into app.entitlement (company_id, created_by, subscription_id, feature_code, valid_from, valid_to)
  select p_company_id, app.current_actor_id(), p_subscription_id, m, clock_timestamp(), v_valid_to
  from unnest(v_modules) m
  where not exists (
    select 1 from app.entitlement e
    where e.company_id = p_company_id
      and e.subscription_id = p_subscription_id
      and e.feature_code = m
      and e.valid_to = v_valid_to
      and e.cancelled_at is null
  );

  update app.entitlement e
  set valid_to = clock_timestamp(),
      updated_at = clock_timestamp(),
      updated_by = app.current_actor_id()
  where e.company_id = p_company_id
    and e.cancelled_at is null
    and (v_map ? e.feature_code)
    and not (e.feature_code = any(v_modules))
    and (e.valid_to is null or e.valid_to > clock_timestamp());

  select coalesce(array_agg(link.key order by link.key), '{}'::text[])
  into v_new_links
  from jsonb_each(v_links) link(key, value)
  where not exists (
    select 1 from jsonb_array_elements_text(link.value) req
    where not (req = any(v_modules))
  )
  and exists (
    select 1 from jsonb_array_elements_text(link.value) req
    where not (req = any(v_before))
  );

  insert into app.outbox_event (
    company_id, created_by, topic, aggregate_type, aggregate_id, dedupe_key, payload
  ) values (
    p_company_id,
    app.current_actor_id(),
    'modules_activated',
    'subscription',
    p_subscription_id,
    'modules_activated:' || p_subscription_id || ':' || p_valid_to || ':' || array_to_string(v_modules, ','),
    jsonb_build_object(
      'modules', to_jsonb(v_modules),
      'newLinks', to_jsonb(v_new_links),
      'subscriptionId', p_subscription_id,
      'validTo', p_valid_to,
      'actorId', app.current_actor_id()
    )
  ) on conflict (company_id, topic, dedupe_key) do nothing;

  return v_new_links;
end;
$$;

create or replace function app.set_company_modules_access(
  p_company_id uuid,
  p_mode text
) returns integer language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
declare
  v_count integer;
begin
  if p_company_id is null or p_mode is null or p_mode not in ('ON', 'READ_ONLY') then
    raise exception using errcode = '22023', message = 'INVALID_ACCESS_MODE';
  end if;

  if p_company_id is distinct from app.current_company_id() then
    raise exception using errcode = '42501', message = 'COMPANY_MISMATCH';
  end if;

  update app.company_feature_module
  set access_mode = p_mode,
      updated_at = clock_timestamp()
  where company_id = p_company_id
    and module_id not in ('C', 'B', 'Z', 'X', 'AD')
    and access_mode <> p_mode;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function app.apply_module_purchase(uuid, uuid, text[], date) from public;
grant execute on function app.apply_module_purchase(uuid, uuid, text[], date) to cobil_app;

revoke all on function app.set_company_modules_access(uuid, text) from public;
grant execute on function app.set_company_modules_access(uuid, text) to cobil_app;
