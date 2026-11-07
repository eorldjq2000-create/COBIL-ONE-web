import { planMatches } from './calc';
import { accountScope, assertOpenPeriod, conflict, lockInputs, type Context } from './context';
import { readBankInputs, readCandidates, validateBankAmount } from './inputs';
import type { RunInput } from './schema';
import { activeMatch, insertMatch } from './write';

export async function runBankrec(ctx: Context, input: RunInput) {
  await lockInputs(ctx);
  const account = await accountScope(ctx, input.bank_account_id, true);
  await assertOpenPeriod(ctx, input.from_date, input.to_date, account.branch_id);
  const rows = await readBankInputs(ctx, account.id, input.from_date, input.to_date);
  const pending = [];
  for (const tx of rows) {
    if (tx.branchId !== account.branch_id || tx.status === 'PARTIALLY_MATCHED') throw conflict();
    const active = await activeMatch(ctx, tx.id);
    if (active?.confirmed_at) throw conflict();
    if ((tx.status === 'MATCHED') !== Boolean(active)) throw conflict();
    validateBankAmount(tx);
    if (!active) pending.push(tx);
  }
  const candidates = pending.length ? await readCandidates(ctx, pending[0], true) : [];
  const plan = planMatches(pending, candidates);
  const reconciliations = [];
  let total = BigInt(0);
  for (const match of plan.matches) {
    const tx = pending.find((row) => row.id === match.transactionId)!;
    await assertOpenPeriod(ctx, match.candidate.date, match.candidate.date, tx.branchId);
    const id = await insertMatch(ctx, tx, match.candidate, 'AUTO');
    reconciliations.push({ id, bank_transaction_id: tx.id, journal_line_id: match.candidate.lineId,
      open_item_id: match.candidate.openItemId, amount_krw: match.amount });
    total += BigInt(match.amount);
  }
  return { written: reconciliations.length, transactions_updated: reconciliations.length,
    matched: reconciliations.length, unmatched: plan.unmatched, total_amount_krw: total.toString(), reconciliations };
}
