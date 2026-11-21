import type { PoolClient } from 'pg';
import { countDaysBetweenInclusive } from '@/lib/hr/leaveEntitlement';
import type { LeaveRow } from '@/server/engines/attendance/types';
import { writeLeave } from '@/server/engines/attendance/write';
import { lockAttendance } from '@/server/hr/w4/schema';
import { HttpError } from '@/server/http/errors';
import { todayKst } from '@/server/time/kstDate';
import { type BucketBalance, readLeaveBalance } from './balance';
import { readLeaveEmployees } from './employees';
import { cachedLeaveHolidays } from './holidays';
import { readStatutoryPolicies } from './settings';

// 법정 정책(SPEC §1) 휴가 신청의 제출·승인·취소 규칙(SPEC §5). 비법정 정책은 아무것도 하지 않는다 — 근태 run 이 지금처럼 원장에 쓴다.
type Bucket = 'monthly' | 'annual';
interface LeaveRequestRow extends LeaveRow { cancelled: boolean }

const insufficient = () => new HttpError(409, 'LEAVE_BALANCE_INSUFFICIENT', '남은 연차가 부족합니다');

async function readLeaveRequest(client: PoolClient, companyId: string, id: string): Promise<LeaveRequestRow | null> {
  const r = await client.query<LeaveRequestRow>(
    `SELECT id, employee_id, branch_id, leave_policy_id, units::text AS units,
       to_char(starts_on, 'YYYY-MM-DD') AS starts_on, to_char(ends_on, 'YYYY-MM-DD') AS ends_on,
       cancelled_at IS NOT NULL AS cancelled
     FROM app.leave_request WHERE company_id = $1 AND id = $2 FOR UPDATE`, [companyId, id]);
  return r.rows[0] ?? null;
}

async function statutoryBucket(client: PoolClient, companyId: string, policyId: string): Promise<Bucket | null> {
  const policies = await readStatutoryPolicies(client, companyId);
  if (policyId === policies.monthly) return 'monthly';
  if (policyId === policies.annual) return 'annual';
  return null;
}

/** 하루짜리는 1~8시간, 여러 날은 8의 배수이고 8×달력일수 이하(SPEC §1) */
function validUnits(units: string, startsOn: string, endsOn: string): boolean {
  const hours = Number(units);
  if (!Number.isInteger(hours) || hours <= 0) return false;
  const days = countDaysBetweenInclusive(startsOn, endsOn);
  return days === 1 ? hours <= 8 : hours % 8 === 0 && hours <= 8 * days;
}

/** 잔여는 asOf = starts_on 으로 읽고, 기간 전체가 그 창 안이어야 한다 */
async function bucketFor(client: PoolClient, companyId: string, req: LeaveRow, bucket: Bucket): Promise<BucketBalance> {
  const all = await readLeaveBalance(client, companyId, req.employee_id, req.starts_on, todayKst(), { holidays: cachedLeaveHolidays });
  if (all.holidays_unavailable) throw new HttpError(503, 'LEAVE_HOLIDAYS_UNAVAILABLE', '공휴일 정보를 잠시 가져오지 못했습니다. 잠시 뒤 다시 시도해 주세요');
  const balance = all[bucket];
  if (!balance) throw new HttpError(409, 'INVALID_LEAVE_POLICY', '휴가 기간에 유효한 정책을 확인할 수 없습니다');
  if (!balance.period_start || !balance.period_end || req.starts_on < balance.period_start || req.ends_on > balance.period_end) {
    throw new HttpError(409, 'LEAVE_CROSSES_GRANT_PERIOD', '휴가 기간이 연차 사용 기간을 벗어납니다');
  }
  return balance;
}

async function assertOpen(client: PoolClient, startsOn: string, endsOn: string): Promise<void> {
  const r = await client.query<{ v: boolean }>('SELECT app.leave_period_closed($1::date, $2::date) AS v', [startsOn, endsOn]);
  if (r.rows[0]?.v === true) throw new HttpError(409, 'LEAVE_PERIOD_CLOSED', '마감한 달의 휴가는 바꿀 수 없습니다');
}

/** SUBMITTED 로 갈 때. 이 신청은 이미 SUBMITTED 라 pending 에 들어 있다 */
export async function assertSubmittable(client: PoolClient, companyId: string, req: LeaveRow): Promise<void> {
  const bucket = await statutoryBucket(client, companyId, req.leave_policy_id);
  if (!bucket) return;
  await lockAttendance(client, companyId);
  if (!validUnits(req.units, req.starts_on, req.ends_on)) {
    throw new HttpError(400, 'LEAVE_UNITS_INVALID', '법정 연차는 하루 1~8시간, 여러 날은 8시간 단위로 신청합니다');
  }
  const balance = await bucketFor(client, companyId, req, bucket);
  await assertOpen(client, req.starts_on, req.ends_on);
  if (balance.available_hours < 0) throw insufficient();
}

/** APPROVED 로 갈 때 — 순서를 바꾸지 않는다(SPEC §5 1~5). pending 은 보지 않는다(승인분만) */
export async function applyApproval(client: PoolClient, companyId: string, req: LeaveRow): Promise<void> {
  const bucket = await statutoryBucket(client, companyId, req.leave_policy_id);
  if (!bucket) return;
  await lockAttendance(client, companyId);
  const [employee] = await readLeaveEmployees(client, companyId, { employeeId: req.employee_id });
  if (!employee || employee.branch_id !== req.branch_id) {
    throw new HttpError(409, 'LEAVE_SCOPE_MISMATCH', '직원과 휴가 신청의 지점이 일치하지 않습니다');
  }
  const balance = await bucketFor(client, companyId, req, bucket);
  if (Number(req.units) > balance.balance_hours) throw insufficient();
  await assertOpen(client, req.starts_on, req.ends_on);
  await writeLeave(client, companyId, req);
}

/** leaveRequestsResource.afterTransition — 범용 전이 UPDATE 가 성공한 뒤 같은 트랜잭션 */
export async function afterLeaveTransition(client: PoolClient, companyId: string, id: string, to: string): Promise<void> {
  if (to !== 'SUBMITTED' && to !== 'APPROVED') return;
  const req = await readLeaveRequest(client, companyId, id);
  if (!req) return;
  if (to === 'SUBMITTED') await assertSubmittable(client, companyId, req);
  else await applyApproval(client, companyId, req);
}

/** leaveRequestsResource.beforeCancel — 법정 정책 승인 휴가의 USE 를 역분개 1행으로 되돌린다(지우지 않는다) */
export async function reverseApprovedLeave(client: PoolClient, companyId: string, id: string, reason: string): Promise<void> {
  await lockAttendance(client, companyId);
  const req = await readLeaveRequest(client, companyId, id);
  if (!req || req.cancelled || !(await statutoryBucket(client, companyId, req.leave_policy_id))) return;
  const use = await client.query<{ id: string }>(
    `SELECT l.id FROM app.leave_ledger l
     WHERE l.company_id = $1 AND l.source_type = 'LEAVE_REQUEST' AND l.source_id = $2 AND l.event_type = 'USE'
       AND l.reversal_of_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM app.leave_ledger r WHERE r.company_id = l.company_id AND r.reversal_of_id = l.id)`,
    [companyId, id]);
  if (!use.rows[0]) return;
  await assertOpen(client, req.starts_on, req.ends_on);
  await client.query(
    `INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id, event_date, units, event_type,
       source_type, source_id, reversal_of_id, idempotency_key, reason)
     SELECT company_id, branch_id, employee_id, leave_policy_id, event_date, -units, 'USE', 'LEAVE_REQUEST',
       source_id, id, 'reversal:' || id::text, $3
     FROM app.leave_ledger WHERE company_id = $1 AND id = $2`,
    [companyId, use.rows[0].id, reason]);
}
