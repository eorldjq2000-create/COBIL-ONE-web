import type { RouteContext } from '@/server/http/types';
import { todayKst } from '@/server/time/kstDate';
import { agingBucket, formatDecimal, remainingAmount, sumBalance } from './calc';
import { decimalUnitsOrZero } from './calcAllocation';
import type { ReadInput } from './schema';

const bucketNames = ['0_30', '31_60', '61_90', 'OVER_90'] as const;
type Buckets = Record<typeof bucketNames[number], bigint>;
const emptyBuckets = (): Buckets => ({ '0_30': BigInt(0), '31_60': BigInt(0), '61_90': BigInt(0), OVER_90: BigInt(0) });

export async function readOpenitems(ctx: RouteContext<ReadInput>, aging: boolean) {
  const { client, companyId: company, input } = ctx;
  const asOf = input.as_of ?? todayKst();
  const result = await client.query(`SELECT o.party_id,o.account_id,o.branch_id,o.ledger_side,
      o.transaction_currency,o.original_amount_krw::text,o.original_amount_foreign::text,
      coalesce(o.due_date,j.posting_date)::text AS due_date,
      coalesce(s.krw,0)::text AS allocated_krw,coalesce(s.foreign,0)::text AS allocated_foreign
    FROM app.open_item o JOIN app.journal_line l ON l.company_id=o.company_id AND l.id=o.journal_line_id
    JOIN app.journal_entry j ON j.company_id=l.company_id AND j.id=l.journal_entry_id
    LEFT JOIN LATERAL (SELECT sum(a.amount_krw) AS krw,sum(a.amount_foreign) AS foreign
      FROM app.open_item_allocation a WHERE a.company_id=o.company_id AND a.allocated_on <= $2::date
      AND (a.debit_open_item_id=o.id OR a.credit_open_item_id=o.id)) s ON true
    WHERE o.company_id=$1 AND j.status='POSTED' AND j.posting_date <= $2::date
      AND o.status <> 'VOID' AND o.cancelled_at IS NULL AND j.cancelled_at IS NULL AND l.cancelled_at IS NULL
      AND ($3::uuid IS NULL OR o.branch_id=$3) AND ($4::uuid IS NULL OR o.party_id=$4)
      AND ($5::uuid IS NULL OR o.account_id=$5) AND ($6::uuid IS NULL OR j.id=$6)
      AND ($7::text IS NULL OR o.ledger_side=$7) AND ($8::text IS NULL OR o.transaction_currency=$8)
    ORDER BY o.party_id,o.account_id,o.branch_id,o.ledger_side,o.transaction_currency,o.id`,
  [company, asOf, ctx.branchId ?? null, input.party_id ?? null, input.account_id ?? null,
    input.journal_entry_id ?? null, input.ledger_side ?? null, input.transaction_currency ?? null]);
  const groups = new Map<string, { party_id: string; account_id: string; branch_id: string | null;
    ledger_side: string; transaction_currency: string; krw: bigint; foreign: bigint;
    krwBuckets: Buckets; foreignBuckets: Buckets }>();
  for (const row of result.rows) {
    const key = JSON.stringify([row.party_id, row.account_id, row.branch_id, row.ledger_side, row.transaction_currency]);
    let group = groups.get(key);
    if (!group) {
      group = { party_id: row.party_id, account_id: row.account_id, branch_id: row.branch_id,
        ledger_side: row.ledger_side, transaction_currency: row.transaction_currency,
        krw: BigInt(0), foreign: BigInt(0), krwBuckets: emptyBuckets(), foreignBuckets: emptyBuckets() };
      groups.set(key, group);
    }
    const original = BigInt(row.original_amount_krw);
    const sign = (original < BigInt(0) ? BigInt(-1) : BigInt(1)) * (row.ledger_side === 'AP' ? BigInt(-1) : BigInt(1));
    const krw = sign * remainingAmount(original, BigInt(row.allocated_krw));
    const foreign = row.original_amount_foreign === null ? BigInt(0)
      : sign * (decimalUnitsOrZero(row.original_amount_foreign) - decimalUnitsOrZero(row.allocated_foreign));
    const bucket = agingBucket(asOf, row.due_date);
    group.krw = sumBalance([group.krw, krw]);
    group.foreign = sumBalance([group.foreign, foreign]);
    group.krwBuckets[bucket] += krw;
    group.foreignBuckets[bucket] += foreign;
  }
  return { as_of: asOf, rows: [...groups.values()].map(group => ({
    party_id: group.party_id, account_id: group.account_id, branch_id: group.branch_id,
    ledger_side: group.ledger_side, transaction_currency: group.transaction_currency,
    balance_krw: group.krw.toString(), balance_foreign: group.transaction_currency === 'KRW' ? null : formatDecimal(group.foreign),
    ...(aging ? { buckets_krw: Object.fromEntries(bucketNames.map(key => [key, group.krwBuckets[key].toString()])),
      buckets_foreign: group.transaction_currency === 'KRW' ? null
        : Object.fromEntries(bucketNames.map(key => [key, formatDecimal(group.foreignBuckets[key])])) } : {}),
  })) };
}
