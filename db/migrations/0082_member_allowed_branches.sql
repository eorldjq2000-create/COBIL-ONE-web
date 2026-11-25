-- B-11: 직원별 열람 허용 지점 매핑 테이블 (app.member_allowed_branch)
CREATE TABLE IF NOT EXISTS app.member_allowed_branch (
  company_id uuid NOT NULL REFERENCES app.company(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES app.member(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL REFERENCES app.branch(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (company_id, member_id, branch_id),
  FOREIGN KEY (company_id, member_id) REFERENCES app.member(company_id, id) ON DELETE CASCADE,
  FOREIGN KEY (company_id, branch_id) REFERENCES app.branch(company_id, id) ON DELETE CASCADE
);

ALTER TABLE app.member_allowed_branch ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.member_allowed_branch FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS member_allowed_branch_company_scope ON app.member_allowed_branch;
CREATE POLICY member_allowed_branch_company_scope ON app.member_allowed_branch
  FOR ALL TO cobil_app
  USING (company_id = app.current_company_id())
  WITH CHECK (company_id = app.current_company_id());

REVOKE ALL ON app.member_allowed_branch FROM public, cobil_app;
GRANT SELECT, INSERT, DELETE ON app.member_allowed_branch TO cobil_app;
