import type { PoolClient } from 'pg';
import type { z } from 'zod';
import type { balanceSchema } from '@/server/engines/attendance/schema';
import { HttpError } from '@/server/http/errors';
import { todayKst } from '@/server/time/kstDate';
import { readLeaveBalance } from './balance';
import { cachedLeaveHolidays } from './holidays';
import { readStatutoryPolicies } from './settings';

export interface LedgerBalanceRow { leave_policy_id: string; balance_units: string }

/** 근태 엔진 잔여(완성점검 M12): 법정 정책은 연차 잔여(readLeaveBalance)와 같은 숫자, 비법정 정책은 원장 합계 그대로 */
export async function readLedgerBalances(client: PoolClient, companyId: string, branchId: string | null,
  input: z.infer<typeof balanceSchema>): Promise<LedgerBalanceRow[]> {
  const rows = (await client.query<LedgerBalanceRow>(
    `SELECT l.leave_policy_id,
       to_char(coalesce(sum(l.units), 0), 'FM9999999990.0000') AS balance_units
     FROM app.leave_ledger l
     JOIN app.employee e
       ON e.company_id = l.company_id AND e.id = l.employee_id
       AND e.branch_id IS NOT DISTINCT FROM l.branch_id
     WHERE l.company_id = $1
       AND ($2::uuid IS NULL OR l.branch_id = $2)
       AND l.employee_id = $3
       AND ($4::uuid IS NULL OR l.leave_policy_id = $4)
       AND l.event_date <= $5::date
       AND l.cancelled_at IS NULL
       AND e.cancelled_at IS NULL
     GROUP BY l.leave_policy_id
     ORDER BY l.leave_policy_id`,
    [companyId, branchId, input.employee_id, input.leave_policy_id ?? null, input.as_of])).rows;
  const pol = await readStatutoryPolicies(client, companyId);
  if (!rows.some((r) => r.leave_policy_id === pol.monthly || r.leave_policy_id === pol.annual)) return rows;
  const b = await readLeaveBalance(client, companyId, input.employee_id, input.as_of, todayKst(), { holidays: cachedLeaveHolidays });
  if (b.holidays_unavailable) throw new HttpError(503, 'LEAVE_HOLIDAYS_UNAVAILABLE', '공휴일 정보를 잠시 가져오지 못했습니다. 잠시 뒤 다시 시도해 주세요');
  return rows.map((r) => {
    const bucket = r.leave_policy_id === pol.monthly ? b.monthly : r.leave_policy_id === pol.annual ? b.annual : null;
    return bucket ? { ...r, balance_units: bucket.balance_hours.toFixed(4) } : r;
  });
}
