-- 0035_operator_audit.sql: W4 AD-S 관리자 감사 및 운영자 컨텍스트
-- 1. 운영자 감사 로그 테이블 (WORM: 추가 전용)
CREATE TABLE IF NOT EXISTS app.operator_audit (
  id uuid PRIMARY KEY DEFAULT app.uuidv7(),
  operator_id uuid REFERENCES app.platform_operator(id),
  company_id uuid REFERENCES app.company(id),
  action text NOT NULL CHECK (action ~ '^[A-Z][A-Z0-9_]{0,79}$'),
  succeeded boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS idx_operator_audit_operator_id ON app.operator_audit (operator_id);
CREATE INDEX IF NOT EXISTS idx_operator_audit_company_id ON app.operator_audit (company_id);

ALTER TABLE app.operator_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.operator_audit FORCE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION app.operator_audit_immutable()
RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'app.operator_audit is append-only: updates and deletes are prohibited';
END;
$$;

DROP TRIGGER IF EXISTS trg_operator_audit_immutable ON app.operator_audit;
CREATE TRIGGER trg_operator_audit_immutable
BEFORE UPDATE OR DELETE ON app.operator_audit
FOR EACH ROW EXECUTE FUNCTION app.operator_audit_immutable();

REVOKE ALL ON TABLE app.operator_audit FROM PUBLIC;
REVOKE ALL ON TABLE app.operator_audit FROM cobil_app;

-- 2. 운영자 감사 기록 함수 (SECURITY DEFINER, SYSTEM_ACTOR 허용)
CREATE OR REPLACE FUNCTION app.record_operator_audit(
  p_operator_id uuid,
  p_company_id uuid,
  p_action text,
  p_succeeded boolean
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF p_operator_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM app.platform_operator WHERE id = p_operator_id AND status = 'ACTIVE') THEN
      RETURN false;
    END IF;
  END IF;

  IF p_company_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM app.company WHERE id = p_company_id) THEN
      RETURN false;
    END IF;
  END IF;

  IF p_action IS NULL OR p_action !~ '^[A-Z][A-Z0-9_]{0,79}$' THEN
    RETURN false;
  END IF;

  INSERT INTO app.operator_audit (operator_id, company_id, action, succeeded)
  VALUES (p_operator_id, p_company_id, p_action, p_succeeded);

  RETURN true;
EXCEPTION WHEN OTHERS THEN
  RETURN false;
END; $$;

GRANT EXECUTE ON FUNCTION app.record_operator_audit(uuid, uuid, text, boolean) TO cobil_app;

-- 3. 운영자 대상 회사 컨텍스트 조회 함수 (SECURITY DEFINER)
CREATE OR REPLACE FUNCTION app.operator_company_context(
  p_auth_user_id uuid,
  p_company_id uuid
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_op record;
  v_company record;
BEGIN
  IF p_auth_user_id IS NULL OR p_company_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT id, status INTO v_op
  FROM app.platform_operator
  WHERE auth_user_id = p_auth_user_id;

  IF v_op.id IS NULL OR v_op.status <> 'ACTIVE' THEN
    RETURN NULL;
  END IF;

  SELECT id, company_code, legal_name, status INTO v_company
  FROM app.company
  WHERE id = p_company_id;

  IF v_company.id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_company.id,
    'code', v_company.company_code,
    'name', v_company.legal_name,
    'status', v_company.status
  );
END; $$;

GRANT EXECUTE ON FUNCTION app.operator_company_context(uuid, uuid) TO cobil_app;

-- 4. TOTP 레이트리밋 및 스텝 재사용 방지 테이블 및 함수
CREATE TABLE IF NOT EXISTS app.operator_totp_rate_limit (
  operator_id uuid PRIMARY KEY REFERENCES app.platform_operator(id),
  failed_attempts integer NOT NULL DEFAULT 0,
  last_used_step bigint,
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE app.operator_totp_rate_limit ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.operator_totp_rate_limit FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE app.operator_totp_rate_limit FROM PUBLIC;
REVOKE ALL ON TABLE app.operator_totp_rate_limit FROM cobil_app;

CREATE OR REPLACE FUNCTION app.verify_totp_rate_limit(
  p_operator_id uuid,
  p_step bigint
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_rec record;
BEGIN
  IF p_operator_id IS NULL THEN RETURN 'INVALID'; END IF;
  SELECT * INTO v_rec FROM app.operator_totp_rate_limit WHERE operator_id = p_operator_id;
  IF v_rec.locked_until IS NOT NULL AND v_rec.locked_until > clock_timestamp() THEN
    RETURN 'LOCKED';
  END IF;
  IF v_rec.last_used_step IS NOT NULL AND v_rec.last_used_step >= p_step THEN
    RETURN 'STEP_REUSED';
  END IF;
  RETURN 'OK';
END; $$;

CREATE OR REPLACE FUNCTION app.record_totp_result(
  p_operator_id uuid,
  p_step bigint,
  p_success boolean
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_attempts integer := 0;
  v_locked_until timestamptz := NULL;
BEGIN
  IF p_operator_id IS NULL THEN RETURN 'INVALID'; END IF;
  IF p_success THEN
    INSERT INTO app.operator_totp_rate_limit (operator_id, failed_attempts, last_used_step, locked_until, updated_at)
    VALUES (p_operator_id, 0, p_step, NULL, clock_timestamp())
    ON CONFLICT (operator_id) DO UPDATE SET
      failed_attempts = 0,
      last_used_step = p_step,
      locked_until = NULL,
      updated_at = clock_timestamp();
    RETURN 'OK';
  ELSE
    SELECT failed_attempts INTO v_attempts FROM app.operator_totp_rate_limit WHERE operator_id = p_operator_id;
    v_attempts := COALESCE(v_attempts, 0) + 1;
    IF v_attempts >= 10 THEN
      v_locked_until := clock_timestamp() + interval '15 minutes';
    END IF;

    INSERT INTO app.operator_totp_rate_limit (operator_id, failed_attempts, last_used_step, locked_until, updated_at)
    VALUES (p_operator_id, v_attempts, NULL, v_locked_until, clock_timestamp())
    ON CONFLICT (operator_id) DO UPDATE SET
      failed_attempts = v_attempts,
      locked_until = v_locked_until,
      updated_at = clock_timestamp();

    IF v_attempts >= 10 THEN RETURN 'LOCKED'; ELSE RETURN 'FAILED'; END IF;
  END IF;
END; $$;

GRANT EXECUTE ON FUNCTION app.verify_totp_rate_limit(uuid, bigint) TO cobil_app;
GRANT EXECUTE ON FUNCTION app.record_totp_result(uuid, bigint, boolean) TO cobil_app;
