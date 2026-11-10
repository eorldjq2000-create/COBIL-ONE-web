-- PGR35-CADM: 관리자 전용 DB 역할(cobil_admin) 분리 및 운영자 SECURITY DEFINER 함수 권한 이전
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cobil_admin') THEN
    CREATE ROLE cobil_admin NOLOGIN NOSUPERUSER NOBYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA app TO cobil_admin;

-- 1. 0040 추가 함수 PUBLIC 실행 권한 회수 (0035 함수들은 0035:192에서 이미 회수됨)
REVOKE ALL ON FUNCTION app.record_operator_audit_target(uuid, uuid, text, boolean, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.operator_audit_search(uuid, timestamptz, uuid, int, uuid) FROM PUBLIC;

-- 2. 운영자 전용 SECURITY DEFINER 함수 9개 cobil_app 권한 회수 및 cobil_admin 권한 부여
REVOKE ALL ON FUNCTION app.record_operator_audit(uuid, uuid, text, boolean) FROM cobil_app;
GRANT EXECUTE ON FUNCTION app.record_operator_audit(uuid, uuid, text, boolean) TO cobil_admin;

REVOKE ALL ON FUNCTION app.operator_company_context(uuid, uuid) FROM cobil_app;
GRANT EXECUTE ON FUNCTION app.operator_company_context(uuid, uuid) TO cobil_admin;

REVOKE ALL ON FUNCTION app.verify_totp_rate_limit(uuid, bigint) FROM cobil_app;
GRANT EXECUTE ON FUNCTION app.verify_totp_rate_limit(uuid, bigint) TO cobil_admin;

REVOKE ALL ON FUNCTION app.operator_totp_status(uuid, bigint) FROM cobil_app;
GRANT EXECUTE ON FUNCTION app.operator_totp_status(uuid, bigint) TO cobil_admin;

REVOKE ALL ON FUNCTION app.record_totp_result(uuid, bigint, boolean) FROM cobil_app;
GRANT EXECUTE ON FUNCTION app.record_totp_result(uuid, bigint, boolean) TO cobil_admin;

REVOKE ALL ON FUNCTION app.complete_operator_mfa(uuid, bigint, uuid, text) FROM cobil_app;
GRANT EXECUTE ON FUNCTION app.complete_operator_mfa(uuid, bigint, uuid, text) TO cobil_admin;

REVOKE ALL ON FUNCTION app.operator_mfa_session_time(uuid, uuid) FROM cobil_app;
GRANT EXECUTE ON FUNCTION app.operator_mfa_session_time(uuid, uuid) TO cobil_admin;

REVOKE ALL ON FUNCTION app.record_operator_audit_target(uuid, uuid, text, boolean, text, text, text) FROM cobil_app;
GRANT EXECUTE ON FUNCTION app.record_operator_audit_target(uuid, uuid, text, boolean, text, text, text) TO cobil_admin;

REVOKE ALL ON FUNCTION app.operator_audit_search(uuid, timestamptz, uuid, int, uuid) FROM cobil_app;
GRANT EXECUTE ON FUNCTION app.operator_audit_search(uuid, timestamptz, uuid, int, uuid) TO cobil_admin;

-- 3. 고객 앱/관리자 앱 공용 함수 resolve_identity(uuid)는 cobil_admin 에도 추가 부여 (cobil_app 권한 유지)
GRANT EXECUTE ON FUNCTION app.resolve_identity(uuid) TO cobil_admin;
