import type { PoolClient } from 'pg';
import { reject } from './calc';

export async function lockClosingTables(client: PoolClient) {
  // 없는 마감잠금 행의 동시 INSERT도 막는다. 여러 run의 SHARE 잠금은 서로 호환된다.
  await client.query('LOCK TABLE app.fiscal_year, app.accounting_period, app.module_closing_lock IN SHARE MODE');
}

export async function assertOpenDate(client: PoolClient, company: string, date: string, branch: string | null) {
  const periods = await client.query(`SELECT p.status, f.status AS year_status, p.cancelled_at,
      f.cancelled_at AS year_cancelled
    FROM app.accounting_period p JOIN app.fiscal_year f
      ON f.company_id=p.company_id AND f.id=p.fiscal_year_id
    WHERE p.company_id=$1 AND $2::date BETWEEN p.starts_on AND p.ends_on
      AND $2::date BETWEEN f.starts_on AND f.ends_on
      AND (p.branch_id IS NULL OR p.branch_id=$3)
      AND (f.branch_id IS NULL OR f.branch_id=$3)`, [company, date, branch]);
  if (!periods.rows.length || periods.rows.some(row => row.status !== 'OPEN' || row.year_status !== 'OPEN'
    || row.cancelled_at || row.year_cancelled)) {
    reject('PERIOD_CLOSED', '유효한 미마감 회계기간이 필요합니다');
  }
  const locked = await client.query(`SELECT id FROM app.module_closing_lock
    WHERE company_id=$1 AND module_type='ACCOUNTING' AND is_locked AND cancelled_at IS NULL
      AND lock_year_month=date_trunc('month',$2::date)::date
      AND (branch_id IS NULL OR branch_id=$3)`, [company, date, branch]);
  if (locked.rowCount) reject('PERIOD_CLOSED', '회계 마감된 날짜의 미결 항목은 변경할 수 없습니다');
}
