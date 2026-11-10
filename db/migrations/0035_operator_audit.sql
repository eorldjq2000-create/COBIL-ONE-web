-- 0035_operator_audit.sql: W4 AD-S 관리자 감사 및 운영자 컨텍스트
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
  IF p_operator_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM app.platform_operator WHERE id = p_operator_id AND status = 'ACTIVE'
  ) THEN
    RETURN false;
  END IF;
  IF p_company_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM app.company WHERE id = p_company_id) THEN
    RETURN false;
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
LANGUAGE sql SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT jsonb_build_object('id', c.id, 'code', c.company_code, 'name', c.legal_name, 'status', c.status)
  FROM app.company c WHERE c.id = p_company_id AND EXISTS (
    SELECT 1 FROM app.platform_operator WHERE auth_user_id = p_auth_user_id AND status = 'ACTIVE'
  );
$$;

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

CREATE OR REPLACE FUNCTION app.verify_totp_rate_limit(p_operator_id uuid, p_step bigint)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_rec record;
BEGIN
  IF p_step IS NULL OR p_step < 0 OR NOT EXISTS (
    SELECT 1 FROM app.platform_operator WHERE id = p_operator_id AND status = 'ACTIVE'
  ) THEN RETURN 'INVALID'; END IF;
  -- Reserve the attempt before contacting GoTrue; the row lock serializes competing requests.
  INSERT INTO app.operator_totp_rate_limit AS t (operator_id, failed_attempts)
  VALUES (p_operator_id, 1)
  ON CONFLICT (operator_id) DO UPDATE SET
    failed_attempts = t.failed_attempts + 1,
    locked_until = CASE WHEN (t.failed_attempts+1) % 10 = 0 THEN clock_timestamp()
      + least(interval '24 hours', interval '15 minutes' * power(2, least((t.failed_attempts+1)/10 - 1, 7))) ELSE NULL END,
    updated_at = clock_timestamp()
  WHERE (t.locked_until IS NULL OR t.locked_until <= clock_timestamp())
    AND (t.last_used_step IS NULL OR t.last_used_step < p_step - 2)
  RETURNING * INTO v_rec;
  IF FOUND THEN
    RETURN CASE WHEN v_rec.locked_until IS NULL THEN 'OK' ELSE 'LOCKED' END;
  END IF;
  SELECT * INTO v_rec FROM app.operator_totp_rate_limit WHERE operator_id = p_operator_id;
  IF v_rec.locked_until IS NOT NULL AND v_rec.locked_until > clock_timestamp() THEN
    RETURN 'LOCKED';
  END IF;
  IF v_rec.last_used_step IS NOT NULL AND v_rec.last_used_step >= p_step - 2 THEN
    RETURN 'STEP_REUSED';
  END IF;
  RETURN 'INVALID';
END; $$;

CREATE OR REPLACE FUNCTION app.operator_totp_status(p_operator_id uuid, p_step bigint)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_rec record;
BEGIN
  IF p_step IS NULL OR p_step < 0 OR NOT EXISTS (
    SELECT 1 FROM app.platform_operator WHERE id = p_operator_id AND status = 'ACTIVE'
  ) THEN RETURN 'INVALID'; END IF;
  SELECT locked_until, last_used_step INTO v_rec FROM app.operator_totp_rate_limit WHERE operator_id = p_operator_id;
  IF NOT FOUND THEN RETURN 'INVALID'; END IF;
  IF v_rec.locked_until > clock_timestamp() THEN RETURN 'LOCKED'; END IF;
  IF v_rec.last_used_step >= p_step - 2 THEN RETURN 'STEP_REUSED'; END IF;
  RETURN 'FAILED';
END; $$;

CREATE OR REPLACE FUNCTION app.record_totp_result(p_operator_id uuid, p_step bigint, p_success boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_status text;
BEGIN
  IF p_step IS NULL OR p_step < 0 OR p_success IS NULL OR NOT EXISTS (
    SELECT 1 FROM app.platform_operator WHERE id = p_operator_id AND status = 'ACTIVE'
  ) THEN RETURN 'INVALID'; END IF;
  IF p_success THEN
    UPDATE app.operator_totp_rate_limit SET failed_attempts = 0, last_used_step = p_step,
      locked_until = NULL, updated_at = clock_timestamp()
    WHERE operator_id = p_operator_id AND failed_attempts > 0
      AND (locked_until IS NULL OR locked_until <= clock_timestamp())
      AND (last_used_step IS NULL OR last_used_step < p_step - 2);
    IF FOUND THEN RETURN 'OK'; END IF;
  END IF;
  v_status := app.operator_totp_status(p_operator_id, p_step);
  RETURN CASE WHEN p_success AND v_status = 'FAILED' THEN 'INVALID' ELSE v_status END;
END; $$;

GRANT EXECUTE ON FUNCTION app.verify_totp_rate_limit(uuid, bigint), app.operator_totp_status(uuid, bigint) TO cobil_app;

CREATE TABLE IF NOT EXISTS app.operator_mfa_session (
  session_id uuid PRIMARY KEY,
  operator_id uuid NOT NULL REFERENCES app.platform_operator(id),
  verified_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX IF NOT EXISTS idx_operator_mfa_session_operator_id ON app.operator_mfa_session (operator_id);
ALTER TABLE app.operator_mfa_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.operator_mfa_session FORCE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE app.operator_mfa_session FROM PUBLIC, cobil_app;

CREATE OR REPLACE FUNCTION app.complete_operator_mfa(
  p_operator_id uuid, p_step bigint, p_session_id uuid, p_action text
) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE v_status text;
BEGIN
  IF p_session_id IS NULL OR p_action IS NULL OR p_action NOT IN ('ADMIN_MFA_VERIFY', 'ADMIN_MFA_ENROLL') THEN
    RAISE EXCEPTION 'INVALID_REQUEST';
  END IF;
  v_status := app.record_totp_result(p_operator_id, p_step, true);
  IF v_status IS DISTINCT FROM 'OK' THEN RETURN v_status; END IF;
  IF NOT app.record_operator_audit(p_operator_id, NULL, p_action, true) THEN
    RAISE EXCEPTION 'AUDIT_UNAVAILABLE';
  END IF;
  INSERT INTO app.operator_mfa_session AS s (session_id, operator_id) VALUES (p_session_id, p_operator_id)
  ON CONFLICT (session_id) DO UPDATE SET verified_at = clock_timestamp()
    WHERE s.operator_id = EXCLUDED.operator_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'AUTH_INVALID'; END IF;
  RETURN 'OK';
END; $$;

CREATE OR REPLACE FUNCTION app.operator_mfa_session_time(p_operator_id uuid, p_session_id uuid)
RETURNS double precision LANGUAGE sql SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT extract(epoch FROM s.verified_at)::double precision FROM app.operator_mfa_session s
  JOIN app.platform_operator o ON o.id = s.operator_id AND o.status = 'ACTIVE'
  WHERE s.operator_id = p_operator_id AND s.session_id = p_session_id;
$$;
REVOKE ALL ON FUNCTION app.record_operator_audit(uuid, uuid, text, boolean),
  app.operator_company_context(uuid, uuid), app.verify_totp_rate_limit(uuid, bigint), app.operator_totp_status(uuid, bigint),
  app.record_totp_result(uuid, bigint, boolean), app.complete_operator_mfa(uuid, bigint, uuid, text),
  app.operator_mfa_session_time(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.complete_operator_mfa(uuid, bigint, uuid, text),
  app.operator_mfa_session_time(uuid, uuid) TO cobil_app;
