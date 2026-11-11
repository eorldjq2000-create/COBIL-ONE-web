-- 0057: 운영자 설정 허용 키에 billing.module_price_<id> 8개 추가

CREATE OR REPLACE FUNCTION app.operator_set_platform_setting(
  p_operator_id uuid,
  p_key text,
  p_value jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF p_operator_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM app.platform_operator WHERE id = p_operator_id AND status = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'OPERATOR_INACTIVE';
  END IF;

  IF jsonb_typeof(p_value) <> 'number' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_REQUEST';
  END IF;

  IF (p_value::text::numeric <> trunc(p_value::text::numeric)) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_REQUEST';
  END IF;

  IF p_key IN ('token_cost.ai_execute', 'token_cost.ocr_business_card') THEN
    IF (p_value::text::numeric < 1) OR (p_value::text::numeric > 1000) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_REQUEST';
    END IF;
  ELSIF p_key IN (
    'billing.module_price_core',
    'billing.module_price_scm',
    'billing.module_price_production',
    'billing.module_price_sales',
    'billing.module_price_finance',
    'billing.module_price_hr',
    'billing.module_price_approval',
    'billing.module_price_qms'
  ) THEN
    IF (p_value::text::numeric < 0) OR (p_value::text::numeric > 10000000) THEN
      RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_REQUEST';
    END IF;
  ELSE
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_REQUEST';
  END IF;

  INSERT INTO app.platform_setting (setting_key, value, updated_at, updated_by)
  VALUES (p_key, p_value, clock_timestamp(), p_operator_id)
  ON CONFLICT (setting_key) DO UPDATE
    SET value = EXCLUDED.value,
        updated_at = clock_timestamp(),
        updated_by = EXCLUDED.updated_by;

  IF NOT app.record_operator_audit(p_operator_id, NULL, 'PLATFORM_SETTING_SET', true) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'AUDIT_UNAVAILABLE';
  END IF;

  RETURN jsonb_build_object('key', p_key, 'value', p_value);
END;
$$;

REVOKE ALL ON FUNCTION app.operator_set_platform_setting(uuid, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.operator_set_platform_setting(uuid, text, jsonb) TO cobil_admin;
