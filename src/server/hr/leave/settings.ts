import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { LeaveMode } from '@/lib/hr/leaveEntitlement';
import type { AttendanceBasis, BasisHistoryEntry } from '@/lib/hr/leaveAttendanceRate';
import { LEAVE_ATTENDANCE_EFFECTIVE_FROM } from '@/lib/hr/leaveAttendanceRate';
import { HttpError } from '@/server/http/errors';
import { withCompanyWide } from './employees';

export const LEAVE_ACCRUAL_KEY = 'hr.leave_accrual';
export const ATTENDANCE_BASIS_KEY = 'hr.attendance_basis';
/** 근태 run 의 정책 유효성 검사를 어떤 휴가 날짜로도 통과하게 하는 법정 정책 valid_from(SPEC §3 ④) */
export const STATUTORY_POLICY_VALID_FROM = '2000-01-01';

export type StatutoryAccrual = 'STATUTORY_ANNUAL' | 'STATUTORY_MONTHLY';

export function statutoryRule(accrual: StatutoryAccrual) {
  return { v: 1, unit: 'HOUR', accrual };
}

const modeValue = z.object({ mode: z.enum(['OFF', 'HIRE_DATE', 'FISCAL_JAN1']), started_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).strict();
const basisValue = z.object({ basis: z.enum(['PUNCH', 'EXCEPTION']) }).strict();

export interface StatutoryPolicies {
  annual: string | null;
  monthly: string | null;
}

export interface LeaveSettings {
  mode: LeaveMode;
  attendance_basis: AttendanceBasis;
  basis_history: BasisHistoryEntry[];
  policies: StatutoryPolicies;
  /** 연차 자동 계산을 처음 켠 날(KST). 없으면 판정 꺼짐 */
  started_on: string | null;
  locked: boolean;
}

interface SettingRow {
  setting_key: string;
  value: unknown;
  from_kst: string;
  at_utc: string;
}

const invalid = () => new HttpError(503, 'LEAVE_SETTINGS_INVALID', '연차 설정을 확인할 수 없습니다');

/** 행이 곧 이력이다(SPEC §3). 같은 요청에서 SET 한 행도 보이게 effective_from 으로 거르지 않는다 */
async function readSettingRows(client: PoolClient, companyId: string): Promise<SettingRow[]> {
  const r = await client.query<SettingRow>(`SELECT setting_key, value,
      to_char(effective_from AT TIME ZONE 'Asia/Seoul', 'YYYY-MM-DD') AS from_kst,
      to_char(effective_from AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at_utc
    FROM app.company_setting
    WHERE company_id = $1 AND setting_key IN ($2, $3) AND cancelled_at IS NULL
    ORDER BY effective_from, id`, [companyId, LEAVE_ACCRUAL_KEY, ATTENDANCE_BASIS_KEY]);
  return r.rows;
}

export async function readStatutoryPolicies(client: PoolClient, companyId: string): Promise<StatutoryPolicies> {
  const r = await client.query<{ id: string; accrual: string }>(`SELECT id, accrual_rule->>'accrual' AS accrual FROM app.leave_policy
    WHERE company_id = $1 AND cancelled_at IS NULL AND accrual_rule IN ($2::jsonb, $3::jsonb)`,
  [companyId, JSON.stringify(statutoryRule('STATUTORY_ANNUAL')), JSON.stringify(statutoryRule('STATUTORY_MONTHLY'))]);
  const find = (accrual: StatutoryAccrual) => r.rows.find((row) => row.accrual === accrual)?.id ?? null;
  return { annual: find('STATUTORY_ANNUAL'), monthly: find('STATUTORY_MONTHLY') };
}

/** 법정 정책을 가리키는 원장 행이 하나라도 있으면 방식을 바꿀 수 없다(SPEC §3 PUT 2). 다른 지점 행도 센다 */
async function readLocked(client: PoolClient, companyId: string, policies: StatutoryPolicies): Promise<boolean> {
  const ids = [policies.annual, policies.monthly].filter((id): id is string => id !== null);
  if (ids.length === 0) return false;
  return withCompanyWide(client, async () => {
    const r = await client.query<{ v: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM app.leave_ledger WHERE company_id = $1 AND leave_policy_id = ANY($2::uuid[])) AS v',
      [companyId, ids]);
    return r.rows[0]?.v === true;
  });
}

export async function readLeaveSettings(client: PoolClient, companyId: string): Promise<LeaveSettings> {
  let mode: LeaveMode = 'OFF';
  let startedOn: string | null = null;
  const history: BasisHistoryEntry[] = [];
  for (const row of await readSettingRows(client, companyId)) {
    if (row.setting_key === LEAVE_ACCRUAL_KEY) {
      const parsed = modeValue.safeParse(row.value);
      if (!parsed.success) throw invalid();
      mode = parsed.data.mode;
      if (startedOn === null && parsed.data.started_on !== undefined) startedOn = parsed.data.started_on;
    } else {
      const parsed = basisValue.safeParse(row.value);
      if (!parsed.success) throw invalid();
      history.push({ basis: parsed.data.basis, from: row.from_kst, at: row.at_utc });
    }
  }
  const policies = await readStatutoryPolicies(client, companyId);
  const attendanceBasis: AttendanceBasis = history.length > 0 ? history[history.length - 1].basis : 'EXCEPTION';
  return { mode, attendance_basis: attendanceBasis, basis_history: history, policies, started_on: startedOn, locked: await readLocked(client, companyId, policies) };
}

/** 출근율 판정 시행일 = 회사 시작일. 시작일이 없으면 상수(판정 꺼짐) */
export function judgementStart(s: Pick<LeaveSettings, 'started_on'>): string {
  return s.started_on ?? LEAVE_ATTENDANCE_EFFECTIVE_FROM;
}
