import { z } from 'zod';
import { assertOpenDate, lockFinancePeriods } from './period';
import { confirmJournal } from './confirm';
import { readJournal } from './read';
import { createJournal } from './write';
import { permission, reject, reverseSchema, type FinanceContext } from './schema';

export async function reverseJournal(ctx: FinanceContext, id: string, input: z.infer<typeof reverseSchema>) {
  await lockFinancePeriods(ctx.client);
  const original = await readJournal(ctx, id, true);
  await permission(ctx, 'approve', 'journal_entry', original.branch_id);
  if (original.status !== 'POSTED' || original.reversal_of_id) reject('INVALID_REVERSAL_SOURCE');
  if (original.row_version !== input.row_version) reject('STALE_VERSION');
  if (input.posting_date < original.posting_date) reject('INVALID_REVERSAL_DATE', 400);
  await assertOpenDate(ctx.client, ctx.companyId, input.posting_date, original.branch_id);
  const existing = await ctx.client.query(`SELECT id FROM app.journal_entry
    WHERE company_id=$1 AND reversal_of_id=$2 AND cancelled_at IS NULL`, [ctx.companyId, id]);
  if (existing.rows.length) reject('ALREADY_REVERSED');
  const entry = await createJournal(ctx, { header: { posting_date: input.posting_date, description: input.reason },
    lines: original.lines.map(line => ({ account_id: line.account_id, dimension_id: line.dimension_id,
      party_id: line.party_id, base_debit_amount: line.base_credit_amount,
      base_credit_amount: line.base_debit_amount, memo: line.memo })) }, undefined, id,
  { branch: original.branch_id, taxUnit: original.tax_unit_id });
  return confirmJournal(ctx, entry.id, entry.row_version);
}
