import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { LeaveBucket } from '@/lib/hr/leaveEntitlement';
import { HttpError } from '@/server/http/errors';
import { date, lockAttendance, requirePermission, text, uuid } from '@/server/hr/w4/schema';
import { readLeaveEmployees } from './employees';
import { employeeGrants, leaveWindows } from './grants';
import { readLeaveSettings } from './settings';

export const leaveAdjustInput = z.object({
  employee_id: uuid,
  accrual: z.enum(['STATUTORY_ANNUAL', 'STATUTORY_MONTHLY']),
  event_date: date,
  hours: z.number().int().min(-2000).max(2000).refine((h) => h !== 0),
  reason: text(500),
}).strict();
export type LeaveAdjustInput = z.infer<typeof leaveAdjustInput>;
export interface LeaveAdjustment {
  id: string; employee_id: string; leave_policy_id: string; event_date: string; hours: number; reason: string;
}

/** SPEC §7 조정: 회사 잠금 → 직원(지금 RLS) → 본인 금지 → 직원 지점 create 권한 → 모드 → 정책 창 → ADJUST 1행 */
export async function adjustLeave(client: PoolClient, companyId: string, memberId: string, input: LeaveAdjustInput): Promise<LeaveAdjustment> {
  await lockAttendance(client, companyId);
  const [emp] = await readLeaveEmployees(client, companyId, { employeeId: input.employee_id });
  if (!emp) throw new HttpError(404, 'EMPLOYEE_NOT_FOUND', '직원 정보를 찾을 수 없습니다');
  const owner = await client.query<{ member_id: string | null }>(
    'SELECT member_id FROM app.employee WHERE company_id = $1 AND id = $2', [companyId, emp.id]);
  if (owner.rows[0]?.member_id === memberId) {
    throw new HttpError(403, 'LEAVE_ADJUST_SELF_FORBIDDEN', '본인 연차는 조정할 수 없습니다');
  }
  await requirePermission(client, 'create', 'leave_ledger', emp.branch_id);
  const settings = await readLeaveSettings(client, companyId);
  const bucket: LeaveBucket = input.accrual === 'STATUTORY_ANNUAL' ? 'ANNUAL' : 'MONTHLY';
  const policyId = bucket === 'ANNUAL' ? settings.policies.annual : settings.policies.monthly;
  if (settings.mode === 'OFF' || policyId === null) throw new HttpError(409, 'LEAVE_ACCRUAL_OFF', '연차 발생이 꺼져 있습니다');
  const windows = leaveWindows(emp.hired_on, employeeGrants(emp, settings.mode, input.event_date), input.event_date);
  const w = bucket === 'ANNUAL' ? windows.annual : windows.monthly;
  if (w === null || input.event_date < w.from || input.event_date > w.to) {
    throw new HttpError(409, 'LEAVE_ADJUST_OUTSIDE_PERIOD', '조정 날짜가 그 연차 기간 밖입니다');
  }
  const r = await client.query<{ id: string }>(`INSERT INTO app.leave_ledger (company_id, branch_id, employee_id, leave_policy_id,
      event_date, units, event_type, source_type, source_id, idempotency_key, reason)
    VALUES ($1, $2, $3, $4, $5, $6, 'ADJUST', 'HR_ADJUST', app.current_request_id(), 'adjust:' || app.current_request_id()::text, $7)
    RETURNING id`, [companyId, emp.branch_id, emp.id, policyId, input.event_date, input.hours, input.reason]);
  return { id: r.rows[0].id, employee_id: emp.id, leave_policy_id: policyId, event_date: input.event_date, hours: input.hours, reason: input.reason };
}
