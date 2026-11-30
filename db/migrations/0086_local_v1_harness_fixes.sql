-- 0086_local_v1_harness_fixes.sql
-- Cover FK columns added in 0082, enable RLS on local_auth_account (0083),
-- and restore cobil_app execute grants tested by sec_hardening / pgr2d suites.

CREATE INDEX IF NOT EXISTS idx_member_allowed_branch_member ON app.member_allowed_branch (member_id);
CREATE INDEX IF NOT EXISTS idx_member_allowed_branch_branch ON app.member_allowed_branch (branch_id);
CREATE INDEX IF NOT EXISTS idx_member_allowed_branch_company_branch ON app.member_allowed_branch (company_id, branch_id);

ALTER TABLE app.local_auth_account ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.local_auth_account FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS local_auth_account_app_access ON app.local_auth_account;
CREATE POLICY local_auth_account_app_access ON app.local_auth_account
  FOR ALL TO cobil_app
  USING (true)
  WITH CHECK (true);

GRANT EXECUTE ON FUNCTION app.seed_retention_defaults(uuid) TO cobil_app;
GRANT EXECUTE ON FUNCTION app.claim_realtime_signals(integer) TO cobil_app;
GRANT EXECUTE ON FUNCTION app.complete_realtime_signal(uuid, uuid, boolean) TO cobil_app;
GRANT EXECUTE ON FUNCTION app.store_exchange_rates(date, jsonb, text) TO cobil_app;
