import { lockFinancePeriods, assertOpenDate } from './period';
import { readJournal } from './read';
import { permission, reject, type FinanceContext, type JournalInput, type JournalSource } from './schema';
import { createJournal, validateLines } from './write';

export async function assertApproval(ctx: FinanceContext, id: string, type = 'journal_entry') {
  const definitions = await ctx.client.query(`SELECT id FROM app.approval_definition
    WHERE company_id=$1 AND document_type=$2 AND status='ACTIVE' AND cancelled_at IS NULL
      AND (branch_id IS NULL OR branch_id=$3) ORDER BY id FOR SHARE`,
  [ctx.companyId, type, ctx.branchId ?? null]);
  const instances = await ctx.client.query(`SELECT id,status,branch_id FROM app.approval_instance
    WHERE company_id=$1 AND document_type=$2 AND document_id=$3 AND cancelled_at IS NULL FOR SHARE`,
  [ctx.companyId, type, id]);
  if ((definitions.rows.length && !instances.rows.length)
    || instances.rows.some(row => row.status !== 'APPROVED'
      || row.branch_id !== (ctx.branchId ?? null))) reject('APPROVAL_REQUIRED');
}

export async function confirmJournal(ctx: FinanceContext, id: string, rowVersion: string) {
  await lockFinancePeriods(ctx.client);
  const entry = await readJournal(ctx, id, true);
  await permission(ctx, 'approve', 'journal_entry', entry.branch_id);
  if (entry.status !== 'DRAFT') reject('JOURNAL_ALREADY_POSTED');
  if (entry.row_version !== rowVersion) reject('STALE_VERSION');
  await assertOpenDate(ctx.client, ctx.companyId, entry.posting_date, entry.branch_id);
  const scope = await ctx.client.query(`SELECT id FROM app.journal_line
    WHERE company_id=$1 AND journal_entry_id=$2 AND cancelled_at IS NULL
      AND (branch_id IS DISTINCT FROM $3::uuid OR tax_unit_id IS DISTINCT FROM $4::uuid
        OR transaction_currency<>'KRW')`, [ctx.companyId, id, entry.branch_id, entry.tax_unit_id]);
  if (scope.rows.length) reject('INVALID_LINE_SCOPE');
  await validateLines(ctx, { header: { posting_date: entry.posting_date, description: entry.description },
    lines: entry.lines.map(line => ({ account_id: line.account_id, dimension_id: line.dimension_id,
      party_id: line.party_id, base_debit_amount: line.base_debit_amount,
      base_credit_amount: line.base_credit_amount, memo: line.memo })) }, entry.branch_id);
  await assertApproval({ ...ctx, branchId: entry.branch_id }, id);
  await ctx.client.query(`UPDATE app.journal_entry SET status='POSTED',posted_at=clock_timestamp(),
    posted_by=$3,updated_by=$3 WHERE company_id=$1 AND id=$2`, [ctx.companyId, id, ctx.memberId]);
  return readJournal(ctx, id);
}

/** Source callers pass the same PG client; this function never commits. */
export async function createPostedJournal(ctx: FinanceContext, input: JournalInput, source: JournalSource) {
  const entry = await createJournal(ctx, input, source);
  return confirmJournal(ctx, entry.id, entry.row_version);
}
