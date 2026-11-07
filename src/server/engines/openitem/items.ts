import type { PoolClient } from 'pg';
import type { RoundingMode } from '@/server/finance/tax';
import { calculateItem, reject } from './calc';
import type { AllocationItem } from './calcAllocation';
import type { SourceLine } from './load';

export interface OpenItem extends AllocationItem {
  journal_line_id: string;
  posting_date: string;
  due_date: string | null;
  tax_unit_id: string | null;
  fx_rounding: RoundingMode;
}

export async function loadItems(client: PoolClient, company: string, sources: SourceLine[]) {
  const result = await client.query<OpenItem>(`SELECT o.*, j.posting_date::text, o.due_date::text
    FROM app.open_item o JOIN app.journal_line l ON l.company_id=o.company_id AND l.id=o.journal_line_id
    JOIN app.journal_entry j ON j.company_id=l.company_id AND j.id=l.journal_entry_id
    WHERE o.company_id=$1 AND o.journal_line_id=ANY($2::uuid[])
    ORDER BY o.id FOR UPDATE OF o`, [company, sources.map(line => line.id)]);
  const totals = await client.query(`SELECT id, sum(amount_krw)::text AS krw,
      coalesce(sum(amount_foreign),0)::text AS foreign
    FROM (SELECT debit_open_item_id AS id,amount_krw,amount_foreign FROM app.open_item_allocation WHERE company_id=$1
      UNION ALL SELECT credit_open_item_id,amount_krw,amount_foreign FROM app.open_item_allocation WHERE company_id=$1) a
    WHERE id=ANY($2::uuid[]) GROUP BY id`, [company, result.rows.map(row => row.id)]);
  const items = new Map<string, OpenItem>();
  for (const row of result.rows) {
    const sum = totals.rows.find(total => total.id === row.id);
    row.allocated_krw = sum?.krw ?? '0';
    row.allocated_foreign = sum?.foreign ?? '0';
    items.set(row.journal_line_id, row);
  }
  return items;
}

export async function createItem(
  client: PoolClient, company: string, source: SourceLine, rounding: RoundingMode,
): Promise<OpenItem> {
  if (!source.party_id) reject('INVALID_PARTY', '채권·채무 분개선에 거래처가 필요합니다');
  const money = calculateItem(source, rounding);
  const result = await client.query(`INSERT INTO app.open_item
    (company_id,branch_id,tax_unit_id,party_id,journal_line_id,account_id,ledger_side,due_date,
      original_amount_krw,transaction_currency,original_amount_foreign,exchange_rate,
      exchange_rate_source,exchange_rate_date,fx_rounding)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
  [company, source.branch_id, source.tax_unit_id, source.party_id, source.id, source.account_id,
    source.ledger_side, source.due_date, money.krw.toString(), source.transaction_currency,
    money.foreign, money.rate, money.source, money.rateDate, rounding]);
  return { id: result.rows[0].id, journal_line_id: source.id, party_id: source.party_id,
    account_id: source.account_id, branch_id: source.branch_id, tax_unit_id: source.tax_unit_id,
    ledger_side: source.ledger_side, transaction_currency: source.transaction_currency,
    original_amount_krw: money.krw.toString(), original_amount_foreign: money.foreign,
    exchange_rate: money.rate, fx_rounding: rounding, due_date: source.due_date,
    posting_date: source.posting_date, allocated_krw: '0', allocated_foreign: '0', status: 'OPEN' };
}
