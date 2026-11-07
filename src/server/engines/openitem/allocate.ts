import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { formatDecimal, reject } from './calc';
import { calculateAllocation } from './calcAllocation';
import type { OpenItem } from './items';
import type { RunInput } from './schema';

export async function allocate(
  client: PoolClient, company: string, items: Map<string, OpenItem>,
  pairs: RunInput['allocations'], date: string, key: string,
) {
  const originalStatuses = new Map([...items.values()].map(item => [item.id, item.status]));
  const touched = new Set<OpenItem>();
  const allocations = [];
  for (const [index, pair] of pairs.entries()) {
    const debit = items.get(pair.debit_journal_line_id);
    const credit = items.get(pair.credit_journal_line_id);
    if (!debit || !credit) throw new HttpError(404, 'NOT_FOUND', '반제할 미결 항목을 찾을 수 없습니다');
    if (date < debit.posting_date || date < credit.posting_date) {
      reject('INVALID_ALLOCATION_DATE', '반제일은 양쪽 전표의 회계일 이후여야 합니다');
    }
    if (debit.tax_unit_id !== credit.tax_unit_id) reject('SCOPE_MISMATCH', '반제 쌍의 사업장이 일치해야 합니다');
    const calculated = calculateAllocation(debit, credit, pair.amount_krw, pair.amount_foreign, debit.fx_rounding);
    const inserted = await client.query(`INSERT INTO app.open_item_allocation
      (company_id,branch_id,tax_unit_id,debit_open_item_id,credit_open_item_id,amount_krw,amount_foreign,
        allocated_on,idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [company, debit.branch_id, debit.tax_unit_id, debit.id, credit.id, calculated.amountKrw.toString(),
      pair.amount_foreign ? formatDecimal(calculated.amountForeign) : null, date, `${key}:${index}`]);
    allocations.push({ id: inserted.rows[0].id, debit_open_item_id: debit.id, credit_open_item_id: credit.id,
      amount_krw: calculated.amountKrw.toString(), amount_foreign: pair.amount_foreign ?? null, allocated_on: date });
    for (const [item, delta] of [[debit, calculated.debit], [credit, calculated.credit]] as const) {
      item.allocated_krw = delta.allocatedKrw.toString();
      item.allocated_foreign = formatDecimal(delta.allocatedForeign);
      item.status = delta.status;
      touched.add(item);
    }
  }
  let statusUpdates = 0;
  for (const item of touched) {
    if (originalStatuses.get(item.id) === item.status) continue;
    const updated = await client.query('UPDATE app.open_item SET status=$3 WHERE company_id=$1 AND id=$2',
      [company, item.id, item.status]);
    statusUpdates += updated.rowCount ?? 0;
  }
  return { allocations, statusUpdates };
}
