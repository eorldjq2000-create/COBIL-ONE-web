import type { PoolClient } from 'pg';
import { LEAVE_ATTENDANCE_EFFECTIVE_FROM } from '@/lib/hr/leaveAttendanceRate';
import { getPool } from '@/server/db/pool';
import { withRequest } from '@/server/db/withRequest';
import { lockAttendance } from '@/server/hr/w4/schema';
import { todayKst } from '@/server/time/kstDate';
import { readLeaveEmployees, withCompanyWide } from './employees';
import { employeeGrants, grantHours } from './grants';
import { readLeaveSettings } from './settings';

/** 출근율 판정이 꺼져 있다는 시행일 값(leaveAttendanceRate.ts:7). 이 동안 부여하면 결근자에게 법보다 더 주므로 쓰지 않는다(SPEC §0) */
const ATTENDANCE_RULE_OFF = '9999-12-31';

export interface CompanyAccrualResult {
  kind: 'DONE' | 'SKIPPED' | 'SKIPPED_ATTENDANCE_OFF';
  written: number;
  mismatched: number;
  expired_active: number;
}

export interface AccrualSummary {
  companies: number;
  written: number;
  mismatched: number;
  skipped: number;
  skipped_attendance_off: number;
  expired_active: number;
  errors: number;
}

const empty = (kind: CompanyAccrualResult['kind']): CompanyAccrualResult => ({ kind, written: 0, mismatched: 0, expired_active: 0 });

const INSERT_CHECK = `INSERT INTO app.leave_entitlement_check (company_id, branch_id, employee_id, leave_policy_id, basis,
    grant_date, expire_date, granted_hours) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  ON CONFLICT (company_id, employee_id, leave_policy_id, grant_date) WHERE cancelled_at IS NULL DO NOTHING RETURNING id`;
const INSERT_ACCRUAL = `INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id, event_date, units,
    event_type, source_type, source_id, idempotency_key) VALUES ($1, $2, $3, $4, $5, $6, 'ACCRUAL', 'ENTITLEMENT_CHECK', $7, $8)`;
const STORED_HOURS = `SELECT granted_hours FROM app.leave_entitlement_check
  WHERE company_id = $1 AND employee_id = $2 AND leave_policy_id = $3 AND grant_date = $4 AND cancelled_at IS NULL`;

/** 한 회사의 오늘(KST)까지 생긴 법정 부여를 한 번만 쓴다(SPEC §2). effectiveFrom 은 시험만 바꾼다 */
export async function writeCompanyAccruals(
  client: PoolClient,
  companyId: string,
  today: string,
  effectiveFrom: string = LEAVE_ATTENDANCE_EFFECTIVE_FROM,
): Promise<CompanyAccrualResult> {
  await lockAttendance(client, companyId);
  const settings = await readLeaveSettings(client, companyId);
  if (settings.mode === 'OFF') return empty('SKIPPED');
  if (effectiveFrom === ATTENDANCE_RULE_OFF) return empty('SKIPPED_ATTENDANCE_OFF');
  const { annual, monthly } = settings.policies;
  if (annual === null || monthly === null) return empty('SKIPPED');
  const result = empty('DONE');
  // ponytail: 회사 하나를 한 트랜잭션으로 돈다. 직원이 수천 명이면 직원 단위로 나눈다(SPEC §11)
  await withCompanyWide(client, async () => {
    for (const emp of await readLeaveEmployees(client, companyId, { statuses: ['ACTIVE', 'LEAVE'] })) {
      if (emp.status === 'ACTIVE' && emp.last_day !== null && emp.last_day < today) {
        result.expired_active += 1;
        continue;
      }
      for (const g of employeeGrants(emp, settings.mode, today)) {
        const policyId = g.bucket === 'MONTHLY' ? monthly : annual;
        const hours = grantHours(g);
        const ins = await client.query<{ id: string }>(INSERT_CHECK,
          [companyId, emp.branch_id, emp.id, policyId, g.basis, g.grantDate, g.expireDate, hours]);
        const checkId = ins.rows[0]?.id;
        if (checkId) {
          await client.query(INSERT_ACCRUAL, [companyId, emp.branch_id, emp.id, policyId, g.grantDate, hours, checkId, `accrual:${checkId}`]);
          result.written += 1;
        } else {
          const stored = await client.query<{ granted_hours: number }>(STORED_HOURS, [companyId, emp.id, policyId, g.grantDate]);
          if (stored.rows[0]?.granted_hours !== hours) result.mismatched += 1;
        }
      }
    }
  });
  return result;
}

/** leave_accrual_route 의 회사마다 그 실행 계정으로 돈다(renewal.ts:13-25 모양). 한 회사가 실패해도 다음 회사를 돈다 */
export async function runLeaveAccrual(
  today: string = todayKst(),
  effectiveFrom: string = LEAVE_ATTENDANCE_EFFECTIVE_FROM,
): Promise<AccrualSummary> {
  const { rows } = await getPool().query<{ company_id: string; actor_member_id: string }>(
    'SELECT company_id, actor_member_id FROM app.leave_accrual_route ORDER BY company_id LIMIT 1000');
  const summary: AccrualSummary = {
    companies: rows.length, written: 0, mismatched: 0, skipped: 0, skipped_attendance_off: 0, expired_active: 0, errors: 0,
  };
  for (const route of rows) {
    try {
      const r = await withRequest({ user_id: route.actor_member_id, companyId: route.company_id },
        (client) => writeCompanyAccruals(client, route.company_id, today, effectiveFrom));
      summary.written += r.written;
      summary.mismatched += r.mismatched;
      summary.expired_active += r.expired_active;
      if (r.kind === 'SKIPPED') summary.skipped += 1;
      if (r.kind === 'SKIPPED_ATTENDANCE_OFF') summary.skipped_attendance_off += 1;
    } catch (err: unknown) {
      summary.errors += 1;
      console.error('[leave-accrual] company failed', { code: (err as { code?: string } | null)?.code });
    }
  }
  return summary;
}
