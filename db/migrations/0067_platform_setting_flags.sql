-- 0067_platform_setting_flags.sql: 운영자 플랫폼 설정 확장 (billing.checkout_extended 불리언 및 billing.extra_seat_price 정수)

create or replace function app.operator_set_platform_setting(
  p_operator_id uuid,
  p_key text,
  p_value jsonb
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
begin
  if p_operator_id is null or not exists (
    select 1 from app.platform_operator where id = p_operator_id and status = 'ACTIVE'
  ) then
    raise exception using errcode = 'P0001', message = 'OPERATOR_INACTIVE';
  end if;

  if p_key = 'billing.checkout_extended' then
    if jsonb_typeof(p_value) <> 'boolean' then
      raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
    end if;
  else
    if jsonb_typeof(p_value) <> 'number' then
      raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
    end if;

    if (p_value::text::numeric <> trunc(p_value::text::numeric)) then
      raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
    end if;

    if p_key in ('token_cost.ai_execute', 'token_cost.ocr_business_card') then
      if (p_value::text::numeric < 1) or (p_value::text::numeric > 1000) then
        raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
      end if;
    elsif p_key in (
      'billing.module_price_core',
      'billing.module_price_scm',
      'billing.module_price_production',
      'billing.module_price_sales',
      'billing.module_price_finance',
      'billing.module_price_hr',
      'billing.module_price_approval',
      'billing.module_price_qms'
    ) then
      if (p_value::text::numeric < 0) or (p_value::text::numeric > 10000000) then
        raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
      end if;
    elsif p_key = 'billing.token_price_milli_krw' then
      if (p_value::text::numeric < 1) or (p_value::text::numeric > 100000) then
        raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
      end if;
    elsif p_key in ('billing.token_discount_pct_mid', 'billing.token_discount_pct_high') then
      if (p_value::text::numeric < 0) or (p_value::text::numeric > 90) then
        raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
      end if;
    elsif p_key = 'billing.token_max_quantity' then
      if (p_value::text::numeric < 100) or (p_value::text::numeric > 10000000) then
        raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
      end if;
    elsif p_key = 'billing.extra_seat_price' then
      if (p_value::text::numeric < 1) or (p_value::text::numeric > 10000000) then
        raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
      end if;
    else
      raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
    end if;
  end if;

  insert into app.platform_setting (setting_key, value, updated_at, updated_by)
  values (p_key, p_value, clock_timestamp(), p_operator_id)
  on conflict (setting_key) do update
    set value = EXCLUDED.value,
        updated_at = clock_timestamp(),
        updated_by = EXCLUDED.updated_by;

  if not app.record_operator_audit(p_operator_id, NULL, 'PLATFORM_SETTING_SET', true) then
    raise exception using errcode = 'P0001', message = 'AUDIT_UNAVAILABLE';
  end if;

  return jsonb_build_object('key', p_key, 'value', p_value);
end;
$$;

revoke all on function app.operator_set_platform_setting(uuid, text, jsonb) from public;
grant execute on function app.operator_set_platform_setting(uuid, text, jsonb) to cobil_admin;
