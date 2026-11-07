import { classifyCandidate } from './calc';
import { accountScope, assertOpenPeriod, conflict, lockInputs, type Context } from './context';
import { findTransaction, readCandidates, validateBankAmount } from './inputs';
import type { MatchInput } from './schema';
import { activeMatch, insertMatch } from './write';

async function lockedTransaction(ctx: Context, id: string) {
  await lockInputs(ctx);
  const initial = await findTransaction(ctx, id);
  await accountScope(ctx, initial.bankAccountId, true);
  const tx = await findTransaction(ctx, id, true);
  await assertOpenPeriod(ctx, tx.date, tx.date, tx.branchId);
  validateBankAmount(tx);
  return tx;
}

export async function matchTransaction(ctx: Context, id: string, input: MatchInput) {
  const tx = await lockedTransaction(ctx, id);
  if (tx.status !== 'UNMATCHED' || await activeMatch(ctx, id)) throw conflict();
  const candidates = await readCandidates(ctx, tx, true);
  const selected = candidates.filter((candidate) => candidate.lineId === input.journal_line_id
    && candidate.openItemId === (input.open_item_id ?? null));
  if (selected.length !== 1 || !classifyCandidate(tx, selected[0], false)) throw conflict();
  await assertOpenPeriod(ctx, selected[0].date, selected[0].date, tx.branchId);
  const reconciliationId = await insertMatch(ctx, tx, selected[0], 'MANUAL');
  return { written: 1, transactions_updated: 1, reconciliation_id: reconciliationId };
}

export async function unmatchTransaction(ctx: Context, id: string, reason: string) {
  const tx = await lockedTransaction(ctx, id);
  const active = await activeMatch(ctx, id);
  if (!active || tx.status !== 'MATCHED') throw conflict();
  // 확정 대사도 명시적 해제로만 취소한다. 원행과 확정 시각은 보존한다.
  const result = await ctx.client.query(`UPDATE app.bank_reconciliation
    SET reversed_at=clock_timestamp(),reversed_by=$3,reversal_reason=$4,updated_by=$3
    WHERE company_id=$1 AND id=$2 AND reversed_at IS NULL`, [ctx.companyId, active.id, ctx.memberId, reason]);
  if (result.rowCount !== 1) throw conflict();
  const updated = await ctx.client.query(`UPDATE app.bank_transaction SET status='UNMATCHED',updated_by=$3
    WHERE company_id=$1 AND id=$2 AND status='MATCHED'`, [ctx.companyId, id, ctx.memberId]);
  if (updated.rowCount !== 1) throw conflict();
  return { written: 1, transactions_updated: 1, reconciliation_id: active.id };
}

export async function confirmTransaction(ctx: Context, id: string) {
  const tx = await lockedTransaction(ctx, id);
  const active = await activeMatch(ctx, id);
  if (!active || active.confirmed_at || tx.status !== 'MATCHED') throw conflict();
  const result = await ctx.client.query(`UPDATE app.bank_reconciliation SET confirmed_at=clock_timestamp(),updated_by=$3
    WHERE company_id=$1 AND id=$2 AND confirmed_at IS NULL AND reversed_at IS NULL`, [ctx.companyId, active.id, ctx.memberId]);
  if (result.rowCount !== 1) throw conflict();
  return { written: 1, reconciliation_id: active.id };
}
