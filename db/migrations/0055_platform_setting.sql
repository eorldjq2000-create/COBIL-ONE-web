-- 0055_platform_setting.sql: 운영자 전역(플랫폼) 설정 표 및 관리 함수

CREATE TABLE IF NOT EXISTS app.platform_setting (
  setting_key text PRIMARY KEY CHECK (setting_key ~ '^(token_cost|billing)\.[a-z_]{1,60}$'),
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES app.platform_operator(id)
);

ALTER TABLE app.platform_setting ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app.platform_setting FROM PUBLIC;
CREATE INDEX IF NOT EXISTS platform_setting_updated_by_idx ON app.platform_setting (updated_by);

-- 1. 전역 설정 읽기 (cobil_app, cobil_admin)
CREATE OR REPLACE FUNCTION app.platform_setting_get(p_key text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT value FROM app.platform_setting WHERE setting_key = p_key;
$$;

REVOKE ALL ON FUNCTION app.platform_setting_get(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.platform_setting_get(text) TO cobil_app, cobil_admin;

-- 2. 운영자 전역 설정 쓰기 (cobil_admin 전용)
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

  IF p_key <> 'token_cost.ai_execute' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_REQUEST';
  END IF;

  IF jsonb_typeof(p_value) <> 'number' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_REQUEST';
  END IF;

  IF (p_value::text::numeric <> trunc(p_value::text::numeric))
     OR (p_value::text::numeric < 1)
     OR (p_value::text::numeric > 1000) THEN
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
