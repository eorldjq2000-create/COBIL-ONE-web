import type { RouteContext } from '@/server/http/types';
import { readFxRounding } from '@/server/finance/money';
import { todayKst } from '@/server/time/kstDate';
import { abs, formatDecimal, reject, remainingAmount } from './calc';
import { decimalUnitsOrZero } from './calcAllocation';
import { allocate } from './allocate';
import { createItem, loadItems } from './items';
import { loadSources } from './load';
import { assertOpenDate, lockClosingTables } from './period';
import type { RunInput } from './schema';

export async function runOpenitem(ctx: RouteContext<RunInput>) {
  const { client, companyId: company, input } = ctx;
  const branch = ctx.branchId ?? null;
  const date = input.allocated_on ?? todayKst();
  await lockClosingTables(client);
  const sources = await loadSources(client, company, branch, input);
  const dates = new Set(sources.lines.map(line => `${line.posting_date}:${line.branch_id ?? ''}`));
  for (const source of sources.lines) {
    const dateKey = `${source.posting_date}:${source.branch_id ?? ''}`;
    if (!dates.delete(dateKey)) continue;
    await assertOpenDate(client, company, source.posting_date, source.branch_id);
  }
  if (input.allocations.length) {
    for (const scope of new Set(sources.lines.map(line => line.branch_id))) {
      await assertOpenDate(client, company, date, scope);
    }
  }
  const items = await loadItems(client, company, sources.lines);
  const selected = sources.lines.filter(line => input.journal_entry_ids.includes(line.journal_entry_id));
  if (selected.some(line => items.has(line.id))) reject('ALREADY_GENERATED', '이미 생성한 미결 스냅숏은 덮어쓸 수 없습니다');
  const rounding = selected.some(line => line.transaction_currency !== 'KRW')
    ? await readFxRounding(client, company) : 'ROUND';
  let created = 0;
  for (const source of selected) {
    items.set(source.id, await createItem(client, company, source, rounding));
    created += 1;
  }
  const { allocations, statusUpdates } = await allocate(client, company, items, input.allocations, date, ctx.idempotencyKey!);
  const affected = new Set([...selected.map(line => line.id), ...sources.refs]);
  const resultItems = [...items.values()].filter(item => affected.has(item.journal_line_id)).map(item => ({
    id: item.id, journal_line_id: item.journal_line_id, ledger_side: item.ledger_side,
    party_id: item.party_id, account_id: item.account_id, transaction_currency: item.transaction_currency,
    original_amount_krw: item.original_amount_krw, original_amount_foreign: item.original_amount_foreign,
    remaining_krw: remainingAmount(BigInt(item.original_amount_krw), BigInt(item.allocated_krw)).toString(),
    remaining_foreign: item.original_amount_foreign === null ? null
      : formatDecimal(decimalUnitsOrZero(item.original_amount_foreign) - decimalUnitsOrZero(item.allocated_foreign)),
    status: item.status,
  }));
  return { written: { open_items: created, allocations: allocations.length, status_updates: statusUpdates },
    items: resultItems, allocations,
    summary: { generated_krw: selected.reduce((sum, line) => {
      return sum + abs(BigInt(line.base_debit_amount) - BigInt(line.base_credit_amount));
    }, BigInt(0)).toString(), allocated_krw: allocations.reduce((sum, row) => sum + BigInt(row.amount_krw), BigInt(0)).toString() } };
}
