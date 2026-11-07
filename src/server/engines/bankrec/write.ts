import { signedKrw, type MatchCandidate } from './calc';
import type { BankRow } from './inputs';
import { conflict, type Context } from './context';

export async function insertMatch(ctx: Context, tx: BankRow, candidate: MatchCandidate, method: 'AUTO' | 'MANUAL') {
  const signed = signedKrw(tx.amount);
  const result = await ctx.client.query<{ id: string }>(`INSERT INTO app.bank_reconciliation
    (company_id,branch_id,bank_transaction_id,journal_line_id,open_item_id,amount_krw,
     matched_at,match_method,created_by)
    VALUES ($1,$2,$3,$4,$5,$6,clock_timestamp(),$7,$8) RETURNING id`,
  [ctx.companyId, tx.branchId, tx.id, candidate.lineId, candidate.openItemId,
    (signed < BigInt(0) ? -signed : signed).toString(), method, ctx.memberId]);
  const update = await ctx.client.query(`UPDATE app.bank_transaction SET status='MATCHED',updated_by=$3
    WHERE company_id=$1 AND id=$2 AND status='UNMATCHED'`, [ctx.companyId, tx.id, ctx.memberId]);
  if (update.rowCount !== 1) throw conflict();
  return result.rows[0].id;
}

export async function activeMatch(ctx: Context, transactionId: string) {
  const result = await ctx.client.query<{ id: string; journal_line_id: string; confirmed_at: Date | null }>(
    `SELECT id,journal_line_id,confirmed_at FROM app.bank_reconciliation
      WHERE company_id=$1 AND bank_transaction_id=$2 AND reversed_at IS NULL FOR UPDATE`,
    [ctx.companyId, transactionId]);
  return result.rows[0];
}
