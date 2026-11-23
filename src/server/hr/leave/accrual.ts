import type { PoolClient } from 'pg';
import { fetchKoreanHolidays } from '@/lib/holidays/koreanHolidays';
import { isJudgedGrant } from '@/lib/hr/leaveAttendanceGrants';
import { type AttendanceInput, LEAVE_ATTENDANCE_EFFECTIVE_FROM } from '@/lib/hr/leaveAttendanceRate';
import { getPool } from '@/server/db/pool';
import { withRequest } from '@/server/db/withRequest';
import { lockAttendance } from '@/server/hr/w4/schema';
import { todayKst } from '@/server/time/kstDate';
import type { LeaveRuntime } from './balance';
import { attendanceRange, type EmployeeAttendance, type HolidayFetcher, readEmployeeAttendance } from './attendanceInput';
import { readLeaveEmployees, withCompanyWide } from './employees';
import { employeeGrants, employeeJudgements } from './grants';
import { prefetchLeaveHolidays } from './holidays';
import { judgementStart, readLeaveSettings } from './settings';
import { holdUntilClosed, type PendingLeave, SNAPSHOT_COLS, snapshotRow, snapshotValues } from './snapshot';

/** 출근율 판정이 꺼져 있다는 시행일 값(leaveAttendanceRate.ts:7). 이 동안 부여하면 결근자에게 법보다 더 주므로 쓰지 않는다(SPEC §0) */
const ATTENDANCE_RULE_OFF = LEAVE_ATTENDANCE_EFFECTIVE_FROM;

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

const NO_ATTENDANCE: AttendanceInput = { days: {}, basisHistory: [], firstPunchDate: null };
const INSERT_CHECK = `INSERT INTO app.leave_entitlement_check (company_id, branch_id, employee_id, leave_policy_id, ${SNAPSHOT_COLS})
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::date[], $17::text[], $18)
  ON CONFLICT (company_id, employee_id, leave_policy_id, grant_date) WHERE cancelled_at IS NULL DO NOTHING RETURNING id`;
const INSERT_ACCRUAL = `INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id, event_date, units,
    event_type, source_type, source_id, idempotency_key) VALUES ($1, $2, $3, $4, $5, $6, 'ACCRUAL', 'ENTITLEMENT_CHECK', $7, $8)`;
const STORED = `SELECT id, status, granted_hours FROM app.leave_entitlement_check
  WHERE company_id = $1 AND employee_id = $2 AND leave_policy_id = $3 AND grant_date = $4 AND cancelled_at IS NULL`;
/** PROVISIONAL 을 FINAL 로 올리는 한 번뿐인 갱신(SPEC §9 create-only) */
const FINALIZE = `UPDATE app.leave_entitlement_check SET (${SNAPSHOT_COLS})
  = ($3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::date[], $15::text[], $16)
  WHERE company_id = $1 AND id = $2 AND status = 'PROVISIONAL' RETURNING id`;
/** 판정 기간과 겹칠 수 있는 승인 대기 휴가(SPEC §9 확정 조건 3) */
const PENDING = `SELECT to_char(starts_on, 'YYYY-MM-DD') AS starts_on, to_char(ends_on, 'YYYY-MM-DD') AS ends_on
  FROM app.leave_request WHERE company_id = $1 AND employee_id = $2 AND status = 'SUBMITTED' AND cancelled_at IS NULL
    AND starts_on < $4::date AND ends_on >= $3::date`;
/** 근태·급여 마감 월(0076 app.leave_closed_months, 다른 지점 행 포함) */
const CLOSED_MONTHS = 'SELECT app.leave_closed_months() AS ym';

/** 한 실행 안에서 해마다 공휴일을 한 번만 묻는다 */
function memoHolidays(fetcher: HolidayFetcher): HolidayFetcher {
  const cache = new Map<number, ReturnType<HolidayFetcher>>();
  return (year) => {
    const hit = cache.get(year);
    if (hit) return hit;
    const p = fetcher(year);
    cache.set(year, p);
    return p;
  };
}

/** 한 회사의 오늘(KST)까지 생긴 법정 부여를 판정해 한 번만 쓴다(SPEC §2, leave-attendance-80 SPEC §9). rt(LeaveRuntime: effectiveFrom 기본 = 회사 started_on, holidays 기본 = fetchKoreanHolidays)는 시험만 바꾼다 */
export async function writeCompanyAccruals(
  client: PoolClient,
  companyId: string,
  today: string,
  rt: LeaveRuntime = {},
): Promise<CompanyAccrualResult> {
  await lockAttendance(client, companyId);
  const settings = await readLeaveSettings(client, companyId);
  const eff = rt.effectiveFrom ?? judgementStart(settings);
  if (settings.mode === 'OFF') return empty('SKIPPED');
  if (eff === ATTENDANCE_RULE_OFF) return empty('SKIPPED_ATTENDANCE_OFF');
  const { annual, monthly } = settings.policies;
  if (annual === null || monthly === null) return empty('SKIPPED');
  const result = empty('DONE');
  const fetchYear = memoHolidays(rt.holidays ?? fetchKoreanHolidays);
  // ponytail: 회사 하나를 한 트랜잭션으로 돈다. 직원이 수천 명이면 직원 단위로 나눈다(SPEC §11)
  // ponytail: 판정 대상 직원마다 26개월 근태를 매일 다시 읽는다. 느려지면 PROVISIONAL 부여가 있는 직원만 읽는다
  await withCompanyWide(client, async () => {
    const closedMonths = new Set((await client.query<{ ym: string }>(CLOSED_MONTHS)).rows.map((r) => r.ym));
    for (const emp of await readLeaveEmployees(client, companyId, { statuses: ['ACTIVE', 'LEAVE'] })) {
      if (emp.status === 'ACTIVE' && emp.last_day !== null && emp.last_day < today) {
        result.expired_active += 1;
        continue;
      }
      let att: EmployeeAttendance | null = null;
      let pending: PendingLeave[] = [];
      if (employeeGrants(emp, settings.mode, today).some((g) => isJudgedGrant(g, eff))) {
        const range = attendanceRange(today);
        att = await readEmployeeAttendance(client, companyId, emp.id, range, settings.basis_history, fetchYear);
        pending = (await client.query<PendingLeave>(PENDING, [companyId, emp.id, range.from, range.to])).rows;
      }
      const attendance = { input: att?.input ?? NO_ATTENDANCE, today, effectiveFrom: eff };
      for (const j of employeeJudgements(emp, settings.mode, today, attendance)) {
        const policyId = j.source.bucket === 'MONTHLY' ? monthly : annual;
        const row = holdUntilClosed(snapshotRow(j, today, eff, att?.flags ?? [], pending), j.judged, closedMonths);
        const values = snapshotValues(row);
        const ins = await client.query<{ id: string }>(INSERT_CHECK, [companyId, emp.branch_id, emp.id, policyId, ...values]);
        const checkId = ins.rows[0]?.id;
        if (checkId) {
          if (row.granted_hours > 0) {
            await client.query(INSERT_ACCRUAL,
              [companyId, emp.branch_id, emp.id, policyId, row.grant_date, row.granted_hours, checkId, `accrual:${checkId}`]);
            result.written += 1;
          }
          continue;
        }
        const stored = (await client.query<{ id: string; status: string; granted_hours: number }>(STORED,
          [companyId, emp.id, policyId, row.grant_date])).rows[0];
        if (!stored || (stored.status === 'FINAL' && stored.granted_hours !== row.granted_hours)) {
          result.mismatched += 1;
        } else if (stored.status === 'PROVISIONAL' && row.status === 'FINAL') {
          const upd = await client.query(FINALIZE, [companyId, stored.id, ...values]);
          const delta = row.granted_hours - stored.granted_hours;
          if (upd.rowCount === 1 && delta !== 0) {
            await client.query(INSERT_ACCRUAL,
              [companyId, emp.branch_id, emp.id, policyId, row.grant_date, delta, stored.id, `accrual-final:${stored.id}`]);
            result.written += 1;
          }
        }
      }
    }
  });
  return result;
}

/** leave_accrual_route 의 회사마다 그 실행 계정으로 돈다(renewal.ts:13-25 모양). 한 회사가 실패해도 다음 회사를 돈다 */
export async function runLeaveAccrual(
  today: string = todayKst(),
  rt: LeaveRuntime = {},
): Promise<AccrualSummary> {
  const BATCH_SIZE = 500;
  const MAX_BATCHES = 200;
  const fetchYear = await prefetchLeaveHolidays(today, rt.holidays ?? fetchKoreanHolidays);
  const summary: AccrualSummary = {
    companies: 0, written: 0, mismatched: 0, skipped: 0, skipped_attendance_off: 0, expired_active: 0, errors: 0,
  };
  let cursor: string | null = null;
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const batchRes: { rows: { company_id: string; actor_member_id: string }[] } = await getPool().query(
      'SELECT company_id, actor_member_id FROM app.leave_accrual_route WHERE ($1::uuid IS NULL OR company_id > $1) ORDER BY company_id LIMIT $2',
      [cursor, BATCH_SIZE],
    );
    const { rows } = batchRes;
    if (rows.length === 0) break;
    summary.companies += rows.length;
    for (const route of rows) {
      try {
        const r = await withRequest({ user_id: route.actor_member_id, companyId: route.company_id },
          (client) => writeCompanyAccruals(client, route.company_id, today, { effectiveFrom: rt.effectiveFrom, holidays: fetchYear }));
        summary.written += r.written;
        summary.mismatched += r.mismatched;
        summary.expired_active += r.expired_active;
        if (r.kind === 'SKIPPED') summary.skipped += 1;
        if (r.kind === 'SKIPPED_ATTENDANCE_OFF') summary.skipped_attendance_off += 1;
      } catch (err: unknown) {
        summary.errors += 1;
        console.error('[leave-accrual] company failed', { company_id: route.company_id, code: (err as { code?: string } | null)?.code });
      }
    }
    cursor = rows[rows.length - 1].company_id;
    if (rows.length < BATCH_SIZE) break;
    if (batch === MAX_BATCHES - 1) console.warn('[leave-accrual] route limit reached', { limit: BATCH_SIZE * MAX_BATCHES });
  }
  if (summary.errors > 0) console.error('[leave-accrual] summary', { companies: summary.companies, errors: summary.errors });
  return summary;
}
