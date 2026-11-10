-- 0040_operator_audit_read.sql: W4 AD-U1 운영자 감사 로그 읽기 및 target 확장

ALTER TABLE app.operator_audit
  ADD COLUMN IF NOT EXISTS target_type text CHECK (target_type ~ '^[a-z][a-z0-9_]{0,39}$'),
  ADD COLUMN IF NOT EXISTS target_id text CHECK (char_length(target_id) <= 200),
  ADD COLUMN IF NOT EXISTS details text CHECK (char_length(details) <= 500);

CREATE INDEX IF NOT EXISTS idx_operator_audit_created_at_id ON app.operator_audit (created_at DESC, id DESC);

CREATE OR REPLACE FUNCTION app.record_operator_audit_target(
  p_operator_id uuid,
  p_company_id uuid,
  p_action text,
  p_succeeded boolean,
  p_target_type text,
  p_target_id text,
  p_details text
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

  IF p_target_type IS NOT NULL AND p_target_type !~ '^[a-z][a-z0-9_]{0,39}$' THEN
    RETURN false;
  END IF;
  IF p_target_id IS NOT NULL AND char_length(p_target_id) > 200 THEN
    RETURN false;
  END IF;
  IF p_details IS NOT NULL AND char_length(p_details) > 500 THEN
    RETURN false;
  END IF;

  INSERT INTO app.operator_audit (operator_id, company_id, action, succeeded, target_type, target_id, details)
  VALUES (p_operator_id, p_company_id, p_action, p_succeeded, p_target_type, p_target_id, p_details);

  RETURN true;
EXCEPTION WHEN OTHERS THEN
  RETURN false;
END; $$;

GRANT EXECUTE ON FUNCTION app.record_operator_audit_target(uuid, uuid, text, boolean, text, text, text) TO cobil_app;

CREATE OR REPLACE FUNCTION app.operator_audit_search(
  p_auth_user_id uuid,
  p_before timestamptz DEFAULT NULL,
  p_before_id uuid DEFAULT NULL,
  p_limit int DEFAULT 100,
  p_company_id uuid DEFAULT NULL
) RETURNS TABLE(
  id uuid,
  operator_id uuid,
  operator_name text,
  company_id uuid,
  action text,
  succeeded boolean,
  target_type text,
  target_id text,
  details text,
  created_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT
    a.id,
    a.operator_id,
    o.display_name AS operator_name,
    a.company_id,
    a.action,
    a.succeeded,
    a.target_type,
    a.target_id,
    a.details,
    a.created_at
  FROM app.operator_audit a
  LEFT JOIN app.platform_operator o ON o.id = a.operator_id
  WHERE EXISTS (
    SELECT 1 FROM app.platform_operator WHERE auth_user_id = p_auth_user_id AND status = 'ACTIVE'
  )
  AND (p_company_id IS NULL OR a.company_id = p_company_id)
  AND (p_before IS NULL OR (a.created_at, a.id) < (p_before, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT least(greatest(coalesce(p_limit, 100), 1), 200);
$$;

GRANT EXECUTE ON FUNCTION app.operator_audit_search(uuid, timestamptz, uuid, int, uuid) TO cobil_app;
