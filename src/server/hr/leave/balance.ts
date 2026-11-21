import type { PoolClient } from 'pg';
import { isJudgedGrant } from '@/lib/hr/leaveAttendanceGrants';
import type { LeaveBucket, LeaveMode } from '@/lib/hr/leaveEntitlement';
import { policyBlock, type RequestablePolicy } from '@/lib/hr/leaveRequestRules';
import { HttpError } from '@/server/http/errors';
import { attendanceRange, type HolidayFetcher, readEmployeeAttendance } from './attendanceInput';
import { type LastDaySource, readLeaveEmployees, withCompanyWide } from './employees';
import { employeeGrants, grantHours, type LeaveWindow, leaveWindows } from './grants';
import { judgementStart, readLeaveSettings } from './settings';

export interface BucketBalance {
  policy_id: string; allocated_hours: number; adjusted_hours: number; used_hours: number; pending_hours: number;
  balance_hours: number; available_hours: number; period_start: string | null; period_end: string | null;
}

export interface GrantView {
  bucket: LeaveBucket; grant_date: string; expire_date: string; hours: number; basis: string;
  status: 'FINAL' | 'PROVISIONAL' | 'PROJECTED'; reason: string | null; mismatch: boolean;
}

export interface LeaveBalance {
  employee_id: string; as_of: string; today: string; mode: LeaveMode; hired_on: string; last_day: string | null;
  last_day_source: LastDaySource | null; contract_expired: boolean; mismatch: boolean; holidays_unavailable: boolean;
  monthly: BucketBalance | null; annual: BucketBalance | null; grants: GrantView[];
}

export interface PolicyView { id: string; code: string; name: string; accrual: string | null }
/** 연차 계산 주입은 이 모양 하나(완성점검 M15): 시행일(기본 = 회사 started_on, settings.ts judgementStart)과 공휴일 조회. 시험만 바꾼다 */
export interface LeaveRuntime { effectiveFrom?: string; holidays?: HolidayFetcher }

interface LedgerRow { leave_policy_id: string; event_type: string; units: number; event_date: string }
interface CheckRow {
  leave_policy_id: string; basis: string; grant_date: string; expire_date: string; granted_hours: number;
  status: 'FINAL' | 'PROVISIONAL'; reason: string | null;
}
interface ReqRow { leave_policy_id: string; starts_on: string; units: number }

const inWin = (w: LeaveWindow | null, d: string) => w !== null && w.from <= d && d <= w.to;

export async function readLeaveBalance(
  client: PoolClient,
  companyId: string,
  employeeId: string,
  asOf: string,
  today: string,
  opts: LeaveRuntime = {},
): Promise<LeaveBalance> {
  const visible = await readLeaveEmployees(client, companyId, { employeeId });
  if (visible.length === 0) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', '직원 정보를 찾을 수 없습니다');
  const settings = await readLeaveSettings(client, companyId);

  return withCompanyWide(client, async () => {
    const [emp] = await readLeaveEmployees(client, companyId, { employeeId });
    if (!emp) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', '직원 정보를 찾을 수 없습니다');
    const head = {
      employee_id: employeeId,
      as_of: asOf,
      today,
      mode: settings.mode,
      hired_on: emp.hired_on,
      last_day: emp.last_day,
      last_day_source: emp.last_day_source,
      contract_expired: emp.status === 'ACTIVE' && emp.last_day !== null && emp.last_day < today,
    };
    const { annual, monthly } = settings.policies;
    if (settings.mode === 'OFF' || !annual || !monthly) {
      return { ...head, mismatch: false, holidays_unavailable: false, monthly: null, annual: null, grants: [] };
    }

    const ids = [annual, monthly];
    const ledger = (await client.query<LedgerRow>(
      `SELECT leave_policy_id, event_type, units::float8 AS units, to_char(event_date, 'YYYY-MM-DD') AS event_date
       FROM app.leave_ledger WHERE company_id = $1 AND employee_id = $2 AND leave_policy_id = ANY($3::uuid[]) AND cancelled_at IS NULL`,
      [companyId, employeeId, ids],
    )).rows;
    const checks = (await client.query<CheckRow>(
      `SELECT leave_policy_id, basis, to_char(grant_date, 'YYYY-MM-DD') AS grant_date,
        to_char(expire_date, 'YYYY-MM-DD') AS expire_date, granted_hours, status, reason
       FROM app.leave_entitlement_check
       WHERE company_id = $1 AND employee_id = $2 AND cancelled_at IS NULL AND leave_policy_id = ANY($3::uuid[])`,
      [companyId, employeeId, ids],
    )).rows;
    const reqs = (await client.query<ReqRow>(
      `SELECT leave_policy_id, to_char(starts_on, 'YYYY-MM-DD') AS starts_on, units::float8 AS units
       FROM app.leave_request
       WHERE company_id = $1 AND employee_id = $2 AND status = 'SUBMITTED' AND cancelled_at IS NULL AND leave_policy_id = ANY($3::uuid[])`,
      [companyId, employeeId, ids],
    )).rows;

    const sources = employeeGrants(emp, settings.mode, asOf);
    const eff = opts.effectiveFrom ?? judgementStart(settings);
    let computed = sources;
    let holidaysUnavailable = false;
    if (sources.some((g) => isJudgedGrant(g, eff))) {
      const att = await readEmployeeAttendance(client, companyId, employeeId, attendanceRange(asOf), settings.basis_history, opts.holidays);
      holidaysUnavailable = att.flags.includes('HOLIDAYS_UNAVAILABLE');
      computed = employeeGrants(emp, settings.mode, asOf, { input: att.input, today, effectiveFrom: eff });
    }
    // 창은 판정 전 부여로 정한다(판정이 0 이어도 기간은 남는다)
    const windows = leaveWindows(emp.hired_on, sources, asOf);
    const grants: GrantView[] = [];

    const buildBucket = (bucket: LeaveBucket, policyId: string, win: LeaveWindow | null): BucketBalance => {
      const finals = checks.filter((c) => c.leave_policy_id === policyId && inWin(win, c.grant_date) && c.grant_date <= asOf);
      const finalDates = new Set(finals.map((c) => c.grant_date));
      for (const c of finals) {
        const match = computed.find((g) => g.bucket === bucket && g.grantDate === c.grant_date);
        grants.push({
          bucket, grant_date: c.grant_date, expire_date: c.expire_date, hours: c.granted_hours, basis: c.basis,
          status: c.status, reason: c.reason, mismatch: c.status === 'FINAL' && (match ? grantHours(match) : 0) !== c.granted_hours,
        });
      }
      let projectedHours = 0;
      if (emp.status !== 'TERMINATED') {
        for (const g of computed) {
          if (g.bucket === bucket && inWin(win, g.grantDate) && !finalDates.has(g.grantDate)) {
            const hrs = grantHours(g);
            projectedHours += hrs;
            grants.push({
              bucket, grant_date: g.grantDate, expire_date: g.expireDate, hours: hrs,
              basis: g.basis, status: 'PROJECTED', reason: null, mismatch: false,
            });
          }
        }
      }
      if (!win) {
        return {
          policy_id: policyId, allocated_hours: 0, adjusted_hours: 0, used_hours: 0, pending_hours: 0,
          balance_hours: 0, available_hours: 0, period_start: null, period_end: null,
        };
      }
      let ledgerAccrual = 0;
      let adjusted = 0;
      let usedSum = 0;
      for (const l of ledger) {
        if (l.leave_policy_id !== policyId || !inWin(win, l.event_date)) continue;
        if (l.event_type === 'ACCRUAL' && l.event_date <= asOf) ledgerAccrual += l.units;
        else if (l.event_type === 'ADJUST') adjusted += l.units;
        else if (l.event_type === 'USE') usedSum += l.units;
      }
      const allocated = ledgerAccrual + projectedHours;
      const used = usedSum === 0 ? 0 : -usedSum;
      const pending = reqs
        .filter((r) => r.leave_policy_id === policyId && inWin(win, r.starts_on))
        .reduce((s, r) => s + r.units, 0);
      const balance = allocated + adjusted - used;
      return {
        policy_id: policyId, allocated_hours: allocated, adjusted_hours: adjusted, used_hours: used,
        pending_hours: pending, balance_hours: balance, available_hours: balance - pending,
        period_start: win.from, period_end: win.to,
      };
    };

    const monthlyBal = buildBucket('MONTHLY', monthly, windows.monthly);
    const annualBal = buildBucket('ANNUAL', annual, windows.annual);
    grants.sort((a, b) => a.grant_date.localeCompare(b.grant_date) || (a.bucket === b.bucket ? 0 : a.bucket === 'MONTHLY' ? -1 : 1));
    return {
      ...head,
      mismatch: grants.some((g) => g.mismatch),
      holidays_unavailable: holidaysUnavailable,
      monthly: monthlyBal,
      annual: annualBal,
      grants,
    };
  });
}

export async function readRequestablePolicies(
  client: PoolClient,
  companyId: string,
  employeeId: string,
  asOf: string,
  mode: LeaveMode,
): Promise<PolicyView[]> {
  const { rows } = await client.query<PolicyView & RequestablePolicy & { employee_branch_id: string | null }>(
    `SELECT p.id, p.code, p.name, p.accrual_rule->>'accrual' AS accrual, to_char(p.valid_from, 'YYYY-MM-DD') AS valid_from,
       to_char(p.valid_to, 'YYYY-MM-DD') AS valid_to, p.branch_id, e.branch_id AS employee_branch_id
     FROM app.leave_policy p JOIN app.employee e ON e.company_id = p.company_id AND e.id = $2
     WHERE p.company_id = $1 AND p.cancelled_at IS NULL
     ORDER BY p.code, p.id`,
    [companyId, employeeId],
  );
  return rows.filter((r) => policyBlock(r, { from: asOf, to: asOf }, mode, r.employee_branch_id) === null)
    .map(({ id, code, name, accrual }) => ({ id, code, name, accrual }));
}
