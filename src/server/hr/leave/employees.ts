import type { PoolClient } from 'pg';

export type LastDaySource = 'CONTRACT' | 'TERMINATED_ON';

export interface LeaveEmployee {
  id: string;
  branch_id: string | null;
  status: string;
  hired_on: string;
  terminated_on: string | null;
  last_day: string | null;
  last_day_source: LastDaySource | null;
}

interface EmployeeRow {
  id: string;
  branch_id: string | null;
  status: string;
  hired_on: string;
  terminated_on: string | null;
  has_contract: boolean;
  contract_ends_on: string | null;
}

const EMPLOYEE_SQL = `SELECT e.id, e.branch_id, e.status,
    to_char(e.hired_on, 'YYYY-MM-DD') AS hired_on,
    to_char(e.terminated_on, 'YYYY-MM-DD') AS terminated_on,
    (k.id IS NOT NULL) AS has_contract,
    to_char(k.ends_on, 'YYYY-MM-DD') AS contract_ends_on
  FROM app.employee e
  LEFT JOIN LATERAL (
    SELECT c.id, c.ends_on FROM app.employment_contract c
    WHERE c.company_id = e.company_id AND c.employee_id = e.id AND c.cancelled_at IS NULL
    ORDER BY c.starts_on DESC, c.id DESC LIMIT 1
  ) k ON true
  WHERE e.company_id = $1 AND e.cancelled_at IS NULL
    AND ($2::uuid IS NULL OR e.id = $2::uuid)
    AND ($3::text[] IS NULL OR e.status = ANY($3::text[]))
  ORDER BY e.hired_on, e.id`;

function toLeaveEmployee(row: EmployeeRow): LeaveEmployee {
  let lastDay = row.terminated_on;
  let source: LastDaySource | null = lastDay === null ? null : 'TERMINATED_ON';
  if (row.has_contract) {
    lastDay = row.contract_ends_on;
    source = lastDay === null ? null : 'CONTRACT';
  }
  return {
    id: row.id, branch_id: row.branch_id, status: row.status, hired_on: row.hired_on,
    terminated_on: row.terminated_on, last_day: lastDay, last_day_source: source,
  };
}

/** 직원 행과 마지막 재직일(SPEC §2 ②: 미취소 최신 계약의 ends_on, 계약이 없으면 terminated_on)을 한 쿼리로 읽는다. 지금 요청의 RLS 그대로다 */
export async function readLeaveEmployees(
  client: PoolClient,
  companyId: string,
  filter: { employeeId?: string; statuses?: string[] } = {},
): Promise<LeaveEmployee[]> {
  const r = await client.query<EmployeeRow>(EMPLOYEE_SQL, [companyId, filter.employeeId ?? null, filter.statuses ?? null]);
  return r.rows.map(toLeaveEmployee);
}

/** documentAccess.ts:77-88 과 같다: 회사 전체 보기를 잠깐 켜고 finally 에서 원래 값으로 되돌린다 */
export async function withCompanyWide<T>(client: PoolClient, fn: () => Promise<T>): Promise<T> {
  const saved = await client.query<{ val: string | null }>("SELECT current_setting('app.company_wide', true) AS val");
  await client.query("SELECT set_config('app.company_wide', 'true', true)");
  try {
    return await fn();
  } finally {
    await client.query("SELECT set_config('app.company_wide', $1, true)", [saved.rows[0]?.val || 'false']);
  }
}
