import type { BankInput, MatchCandidate } from './calc';
import { signedKrw } from './calc';
import { conflict, notFound, type Context } from './context';

export interface BankRow extends BankInput {
  branchId: string | null;
  status: string;
}

const bankColumns = `id,bank_account_id AS "bankAccountId",branch_id AS "branchId",status,
  to_char(occurred_at AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD') AS date,amount_krw::text AS amount,summary`;

export async function readBankInputs(ctx: Context, accountId: string, from: string, to: string) {
  const result = await ctx.client.query<BankRow>(`SELECT ${bankColumns} FROM app.bank_transaction
    WHERE company_id=$1 AND bank_account_id=$2 AND cancelled_at IS NULL
      AND occurred_at >= ($3::date::timestamp AT TIME ZONE 'Asia/Seoul')
      AND occurred_at < (($4::date+1)::timestamp AT TIME ZONE 'Asia/Seoul')
      AND status <> 'IGNORED' AND ($5::uuid IS NULL OR branch_id=$5)
    ORDER BY id FOR UPDATE`, [ctx.companyId, accountId, from, to, ctx.branchId ?? null]);
  return result.rows;
}

export async function findTransaction(ctx: Context, id: string, lock = false) {
  const result = await ctx.client.query<BankRow>(`SELECT ${bankColumns} FROM app.bank_transaction
    WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL
      AND ($3::uuid IS NULL OR branch_id=$3) ${lock ? 'FOR UPDATE' : ''}`,
  [ctx.companyId, id, ctx.branchId ?? null]);
  if (!result.rows[0]) throw notFound();
  return result.rows[0];
}

interface CandidateRow {
  line_id: string; open_item_id: string | null; bank_account_id: string | null;
  date: string; amount: string; original: string | null; allocated: string; description: string;
}

export async function readCandidates(ctx: Context, tx: BankRow, lock = false): Promise<MatchCandidate[]> {
  const result = await ctx.client.query<CandidateRow>(`SELECT jl.id line_id,o.id open_item_id,
    jl.bank_account_id,to_char(j.posting_date,'YYYY-MM-DD') date,
    (jl.base_debit_amount::numeric-jl.base_credit_amount)::text amount,
    o.original_amount_krw::text original,coalesce((SELECT sum(a.amount_krw) FROM app.open_item_allocation a
      WHERE a.company_id=$1 AND (a.debit_open_item_id=o.id OR a.credit_open_item_id=o.id)
        AND a.cancelled_at IS NULL AND a.reversal_of_id IS NULL
        AND NOT EXISTS (SELECT 1 FROM app.open_item_allocation r WHERE r.company_id=a.company_id
          AND r.reversal_of_id=a.id AND r.cancelled_at IS NULL)),0)::text allocated,
    coalesce(nullif(jl.memo,''),j.description) description
    FROM app.journal_line jl JOIN app.journal_entry j ON j.company_id=jl.company_id AND j.id=jl.journal_entry_id
    JOIN app.account a ON a.company_id=jl.company_id AND a.id=jl.account_id
    LEFT JOIN app.open_item o ON o.company_id=jl.company_id AND o.journal_line_id=jl.id
      AND o.cancelled_at IS NULL AND o.status IN ('OPEN','PARTIALLY_SETTLED')
      AND o.branch_id IS NOT DISTINCT FROM jl.branch_id
    WHERE jl.company_id=$1 AND jl.cancelled_at IS NULL AND j.cancelled_at IS NULL
      AND j.status='POSTED' AND j.reversal_of_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM app.journal_entry r WHERE r.company_id=$1
        AND r.reversal_of_id=j.id AND r.status='POSTED' AND r.cancelled_at IS NULL)
      AND jl.branch_id IS NOT DISTINCT FROM $2::uuid AND j.branch_id IS NOT DISTINCT FROM $2::uuid
      AND (jl.bank_account_id IS NULL OR jl.bank_account_id=$3)
      AND (a.code='103' OR o.id IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM app.bank_reconciliation r WHERE r.company_id=$1
        AND r.journal_line_id=jl.id AND r.reversed_at IS NULL)
    ORDER BY jl.id,o.id ${lock ? 'FOR UPDATE OF jl,j' : ''}`,
  [ctx.companyId, tx.branchId, tx.bankAccountId]);
  const candidates: MatchCandidate[] = [];
  for (const row of result.rows) {
    let amount = BigInt(row.amount);
    if (row.open_item_id) {
      if (lock) await ctx.client.query('SELECT id FROM app.open_item WHERE company_id=$1 AND id=$2 FOR UPDATE',
        [ctx.companyId, row.open_item_id]);
      const original = BigInt(row.original!);
      const remaining = (original < BigInt(0) ? -original : original) - BigInt(row.allocated);
      if (remaining <= BigInt(0)) continue;
      amount = original < BigInt(0) ? -remaining : remaining;
    }
    try { signedKrw(amount.toString()); } catch { continue; }
    candidates.push({ id: row.open_item_id ?? row.line_id, lineId: row.line_id,
      openItemId: row.open_item_id, bankAccountId: row.bank_account_id,
      date: row.date, amount: amount.toString(), description: row.description });
  }
  return candidates;
}

export function validateBankAmount(tx: BankRow) {
  try { signedKrw(tx.amount); } catch { throw conflict(); }
}
