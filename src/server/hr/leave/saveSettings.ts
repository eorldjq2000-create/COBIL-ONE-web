import type { PoolClient } from 'pg';
import { z } from 'zod';
import { todayKst } from '@/server/time/kstDate';
import { HttpError } from '@/server/http/errors';
import { lockAttendance } from '@/server/hr/w4/schema';
import {
  ATTENDANCE_BASIS_KEY, LEAVE_ACCRUAL_KEY, STATUTORY_POLICY_VALID_FROM, readLeaveSettings, readLeaveSettingsForRepair, statutoryRule,
  type LeaveSettings, type StatutoryAccrual,
} from './settings';

export const leaveSettingsInput = z.object({
  mode: z.enum(['OFF', 'HIRE_DATE', 'FISCAL_JAN1']),
  attendance_basis: z.enum(['PUNCH', 'EXCEPTION']).optional(),
}).strict();
export type LeaveSettingsInput = z.infer<typeof leaveSettingsInput>;
export type LeaveSettingsView = LeaveSettings & { route_actor_member_id: string | null };

const STATUTORY_NAMES: Record<StatutoryAccrual, string> = { STATUTORY_ANNUAL: '연차', STATUTORY_MONTHLY: '월차' };

export async function readLeaveSettingsView(client: PoolClient, companyId: string): Promise<LeaveSettingsView> {
  const settings = await readLeaveSettings(client, companyId);
  const r = await client.query<{ actor_member_id: string }>(
    'SELECT actor_member_id FROM app.leave_accrual_route WHERE company_id = $1', [companyId]);
  return { ...settings, route_actor_member_id: r.rows[0]?.actor_member_id ?? null };
}

function setSetting(client: PoolClient, companyId: string, key: string, value: unknown) {
  return client.query('SELECT app.manage_company_setting($1, $2, $3, $4::jsonb)', ['SET', companyId, key, JSON.stringify(value)]);
}

/** SPEC §3 PUT 0~5. startedOn 은 처음 켤 때 저장할 시작일(기본 = KST 오늘, 시험만 바꾼다). 이미 시작일이 있으면 그 값을 유지한다 */
export async function saveLeaveSettings(client: PoolClient, companyId: string, memberId: string, input: LeaveSettingsInput,
  startedOn: string = todayKst()): Promise<LeaveSettingsView> {
  await lockAttendance(client, companyId);
  const { settings: current, brokenKeys } = await readLeaveSettingsForRepair(client, companyId);
  const modeBroken = brokenKeys.includes(LEAVE_ACCRUAL_KEY);
  const basisBroken = brokenKeys.includes(ATTENDANCE_BASIS_KEY);
  if (basisBroken && input.attendance_basis === undefined) {
    throw new HttpError(400, 'LEAVE_BASIS_REQUIRED', '근태 기준 설정이 깨져 있어 근태 기준을 함께 저장해야 합니다');
  }
  const modeChanged = input.mode !== current.mode;
  // 방식 행이 깨져 OFF 로 읽히면 원래 방식을 알 수 없다 — 이때만 잠금 검사를 건너뛰어 PUT 이 방식을 되살린다(PGR169 검수 보정)
  if (modeChanged && current.locked && !(modeBroken && current.mode === 'OFF')) {
    throw new HttpError(409, 'LEAVE_MODE_LOCKED', '연차 원장 기록이 있어 발생 방식을 바꿀 수 없습니다');
  }
  if (modeChanged || modeBroken) await setSetting(client, companyId, LEAVE_ACCRUAL_KEY, input.mode === 'OFF' ? { mode: 'OFF' } : { mode: input.mode, started_on: current.started_on ?? startedOn });
  if (input.attendance_basis !== undefined
    && (basisBroken || current.basis_history.length === 0 || input.attendance_basis !== current.attendance_basis)) {
    await setSetting(client, companyId, ATTENDANCE_BASIS_KEY, { basis: input.attendance_basis });
  }
  if (input.mode !== 'OFF') {
    const missing: StatutoryAccrual[] = [];
    if (current.policies.annual === null) missing.push('STATUTORY_ANNUAL');
    if (current.policies.monthly === null) missing.push('STATUTORY_MONTHLY');
    for (const accrual of missing) {
      await client.query(`INSERT INTO app.leave_policy (company_id, branch_id, code, name, accrual_rule, valid_from, valid_to)
        VALUES ($1, NULL, $2, $3, $4::jsonb, $5, NULL)`,
      [companyId, accrual, STATUTORY_NAMES[accrual], JSON.stringify(statutoryRule(accrual)), STATUTORY_POLICY_VALID_FROM]);
    }
  }
  await client.query(`INSERT INTO app.leave_accrual_route (company_id, actor_member_id) VALUES ($1, $2)
    ON CONFLICT (company_id) DO UPDATE SET actor_member_id = excluded.actor_member_id, updated_at = clock_timestamp()`,
  [companyId, memberId]);
  return readLeaveSettingsView(client, companyId);
}
