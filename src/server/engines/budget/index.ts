import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import { loadBudget } from './loadBudget';
import { calculateLines } from './calcLines';
import { writeSnapshot } from './snapshot';
import type { RunBudgetInput } from './schema';
import { budgetConflict } from './conflict';

export async function runBudget(client: PoolClient, companyId: string, input: RunBudgetInput) {
  return budgetConflict(async () => {
    const data = await loadBudget(client, companyId, input.budget_id, input.period_no, 'approve');
    const existing = await client.query(
      `SELECT 1 FROM app.budget_snapshot
       WHERE company_id=$1 AND budget_id=$2 AND period_no=$3 AND kind='RUN'`,
      [companyId, input.budget_id, input.period_no]);
    if (existing.rowCount) throw new HttpError(409, 'SNAPSHOT_FINALIZED', '이미 확정된 예산 계산 결과가 있습니다');
    return writeSnapshot(client, companyId, data, calculateLines(data));
  });
}

export async function previewBudget(client: PoolClient, companyId: string, input: RunBudgetInput) {
  return budgetConflict(async () => {
    const data = await loadBudget(client, companyId, input.budget_id, input.period_no, 'read');
    return { budget_id: data.header.id, period_no: data.period.period_no,
      starts_on: data.period.starts_on, ends_on: data.period.ends_on,
      control_mode: data.controlMode, ...calculateLines(data) };
  });
}
