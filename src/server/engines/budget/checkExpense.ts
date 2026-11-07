import type { PoolClient } from 'pg';
import { HttpError } from '../../http/errors';
import { loadBudget } from './loadBudget';
import { calculateLines } from './calcLines';
import { collectRequested } from './calcActuals';
import { money } from './calc';
import { CheckExpenseSchema, type CheckExpenseInput } from './schema';
import { writeSnapshot } from './snapshot';
import { budgetConflict } from './conflict';

/** Caller must honor allowed and approve in THIS transaction, before releasing the lock.
 * A blocked decision is returned (and recorded); throwing would roll back its audit evidence.
 */
export async function checkExpenseBudget(client: PoolClient, companyId: string, input: CheckExpenseInput) {
  return budgetConflict(async () => {
    const parsed = CheckExpenseSchema.safeParse(input);
    if (!parsed.success) throw new HttpError(400, 'VALIDATION_ERROR', '경비 예산 검사 입력이 올바르지 않습니다');
    const data = await loadBudget(client, companyId, parsed.data.budget_id, parsed.data.period_no, 'approve');
    const expenses = data.sources.expenses.filter(row => row.claim_id === parsed.data.expense_claim_id);
    if (!expenses.length || expenses.some(row => row.status !== 'SUBMITTED')) {
      throw new HttpError(409, 'EXPENSE_NOT_SUBMITTED', '승인 대기 중이며 명세가 있는 경비만 검사할 수 있습니다');
    }
    const result = calculateLines(data, collectRequested(data.sources, parsed.data.expense_claim_id));
    result.allowed = result.lines.every(line => money(line.requested_krw) === BigInt(0) || line.level !== 'BLOCK');
    return writeSnapshot(client, companyId, data, result, parsed.data.expense_claim_id);
  });
}
