import type { PoolClient } from 'pg';
import { companyProfileSchema, profileSettingsSchema, type CompanyProfile } from '@/lib/v2/profile';
import { readProfileSubscription } from './profileSubscription';
import { HttpError } from '@/server/http/errors';

export async function readCompanyProfile(client: PoolClient, companyId: string, memberId: string): Promise<CompanyProfile> {
  // begin_request 설정에서 파생된 범위만 사용한다. 요청 헤더나 JWT의 역할 문자열은 신뢰하지 않는다.
  const companyResult = await client.query('SELECT id, company_code AS code, legal_name AS name, status FROM app.company WHERE id=$1', [companyId]);
  const memberResult = await client.query(`SELECT m.id, m.display_name AS name, m.status FROM app.member m
    WHERE m.company_id=$1 AND m.id=$2 AND m.status='ACTIVE' AND m.cancelled_at IS NULL
      AND EXISTS (SELECT 1 FROM app.membership ms WHERE ms.company_id=m.company_id AND ms.member_id=m.id
        AND ms.cancelled_at IS NULL AND ms.status='ACTIVE' AND ms.valid_from<=CURRENT_DATE
        AND (ms.valid_to IS NULL OR ms.valid_to>=CURRENT_DATE))`, [companyId, memberId]);
  if (!companyResult.rows[0] || !memberResult.rows[0]) throw new HttpError(403, 'INACTIVE_MEMBERSHIP', '활성 소속을 확인할 수 없습니다');
  const scope = (await client.query(`SELECT current_setting('app.company_wide')='true' AS company_wide,
    current_setting('app.allowed_branch_ids')::uuid[] AS branches`)).rows[0];
  const branches = await client.query(`SELECT id, code, name FROM app.branch
    WHERE company_id=$1 AND status='ACTIVE' AND ($2::boolean OR id=ANY($3::uuid[])) ORDER BY code, id`,
  [companyId, scope.company_wide, scope.branches]);
  const permissions = await client.query(`SELECT action, resource_type AS resource, scope_type AS scope, scope_id AS "scopeId"
    FROM app.permission_grant WHERE company_id=$1 AND member_id=$2 AND cancelled_at IS NULL
      AND valid_from <= CURRENT_TIMESTAMP AND (valid_to IS NULL OR valid_to > CURRENT_TIMESTAMP)
    ORDER BY action, resource_type, scope_type, scope_id`, [companyId, memberId]);
  const grade = await client.query(`SELECT g.code, g.name, g.rank_no AS rank
    FROM app.role_grade g JOIN app.permission_grant p ON p.role_grade_id=g.id AND p.company_id=g.company_id
    WHERE p.company_id=$1 AND p.member_id=$2 AND p.cancelled_at IS NULL AND g.cancelled_at IS NULL
      AND p.valid_from <= CURRENT_TIMESTAMP AND (p.valid_to IS NULL OR p.valid_to > CURRENT_TIMESTAMP)
    ORDER BY g.rank_no DESC, g.id LIMIT 1`, [companyId, memberId]);
  const employee = await client.query(`SELECT id, employee_no AS code, branch_id AS "branchId"
    FROM app.employee WHERE company_id=$1 AND member_id=$2 AND cancelled_at IS NULL
    ORDER BY hired_on DESC, id LIMIT 1`, [companyId, memberId]);
  const settingRows = await client.query(`SELECT DISTINCT ON (setting_key) setting_key, value FROM app.company_setting
    WHERE company_id=$1 AND setting_key=ANY($2::text[]) AND cancelled_at IS NULL
      AND effective_from <= CURRENT_TIMESTAMP AND (effective_to IS NULL OR effective_to > CURRENT_TIMESTAMP)
    ORDER BY setting_key, effective_from DESC, id DESC`, [companyId, Object.keys(profileSettingsSchema.shape)]);
  const settings: Record<string, unknown> = {};
  for (const row of settingRows.rows) {
    const parsed = profileSettingsSchema.safeParse({ [row.setting_key]: row.value });
    if (parsed.success) Object.assign(settings, parsed.data);
    else settings[row.setting_key] = null;
  }
  const tokens = await client.query(`SELECT
    COALESCE((SELECT SUM(amount) FROM app.token_ledger WHERE company_id=$1 AND cancelled_at IS NULL),0)
    - COALESCE((SELECT SUM(amount) FROM app.token_hold WHERE company_id=$1 AND status='HELD' AND cancelled_at IS NULL),0) AS balance`, [companyId]);
  const balance = Number(tokens.rows[0].balance);
  if (!Number.isSafeInteger(balance)) throw new Error('Invalid token balance');
  const subscription = await readProfileSubscription(client, companyId);
  const seats = await client.query(`SELECT EXISTS (SELECT 1 FROM app.seat_assignment
    WHERE company_id=$1 AND member_id=$2 AND subscription_id=$3 AND cancelled_at IS NULL
      AND assigned_at<=CURRENT_TIMESTAMP AND (released_at IS NULL OR released_at>CURRENT_TIMESTAMP)) AS assigned`,
  [companyId, memberId, subscription?.id ?? null]);
  return companyProfileSchema.parse({
    company: companyResult.rows[0], member: memberResult.rows[0], grade: grade.rows[0] ?? null,
    employee: employee.rows[0] ?? null, companyWide: scope.company_wide, branches: branches.rows,
    permissions: permissions.rows, subscription, seatAssigned: seats.rows[0].assigned,
    aiTokenBalance: balance, settings,
  });
}
