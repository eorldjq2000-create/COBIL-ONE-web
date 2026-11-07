import { classifyCandidate } from './calc';
import { accountScope, type Context } from './context';
import { findTransaction, readCandidates, validateBankAmount } from './inputs';
import type { RunInput } from './schema';

export async function listReconciliations(ctx: Context, input: RunInput & { cursor?: string }) {
  await accountScope(ctx, input.bank_account_id);
  const result = await ctx.client.query(`SELECT r.id,r.bank_transaction_id,r.journal_line_id,r.open_item_id,
    r.amount_krw::text,r.match_method,to_char(t.occurred_at AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD') occurred_on,
    to_char(r.matched_at AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD"T"HH24:MI:SS.MS"+09:00"') matched_at,
    to_char(r.confirmed_at AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD"T"HH24:MI:SS.MS"+09:00"') confirmed_at,
    to_char(r.reversed_at AT TIME ZONE 'Asia/Seoul','YYYY-MM-DD"T"HH24:MI:SS.MS"+09:00"') reversed_at
    FROM app.bank_reconciliation r JOIN app.bank_transaction t
      ON t.company_id=r.company_id AND t.id=r.bank_transaction_id
    WHERE r.company_id=$1 AND t.bank_account_id=$2 AND t.cancelled_at IS NULL
      AND t.occurred_at >= ($3::date::timestamp AT TIME ZONE 'Asia/Seoul')
      AND t.occurred_at < (($4::date+1)::timestamp AT TIME ZONE 'Asia/Seoul')
      AND ($5::uuid IS NULL OR r.branch_id=$5) AND ($6::uuid IS NULL OR r.id>$6)
    ORDER BY r.id LIMIT 101`,
  [ctx.companyId, input.bank_account_id, input.from_date, input.to_date, ctx.branchId ?? null, input.cursor ?? null]);
  const rows = result.rows.slice(0, 100);
  return { reconciliations: rows, next_cursor: result.rows.length > 100 ? rows[99].id : null };
}

export async function listCandidates(ctx: Context, id: string) {
  const tx = await findTransaction(ctx, id);
  await accountScope(ctx, tx.bankAccountId);
  validateBankAmount(tx);
  const candidates = (await readCandidates(ctx, tx)).flatMap((candidate) => {
    const match = classifyCandidate(tx, candidate);
    if (!match) return [];
    return [{ journal_line_id: match.lineId, open_item_id: match.openItemId, amount_krw: match.amount,
      posting_date: match.date, date_diff_days: match.dateDiffDays, kind: match.kind }];
  });
  return { candidates };
}
