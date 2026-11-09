import { z } from 'zod';
import { nextDocumentNo } from '@/server/db/documentNo';
import { checkExpenseBudget } from '@/server/engines/budget/checkExpense';
import { assertApproval, createPostedJournal } from './confirm';
import { assertOpenDate, lockFinancePeriods } from './period';
import { date, financeRecord, financeScope, money, permission, positiveMoney, reject,
  text, uuid, version, type FinanceContext } from './schema';
import { validateLines } from './write';

const expenseLine = z.object({ account_id: uuid, dimension_id: uuid.nullable().optional(),
  amount_krw: positiveMoney, tax_amount_krw: money.default('0') }).strict()
  .refine(line => money.safeParse(line.amount_krw).success && money.safeParse(line.tax_amount_krw).success
    && BigInt(line.tax_amount_krw) <= BigInt(line.amount_krw));
export const expenseSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('SAVE'), expense_id: uuid.optional(), row_version: version.optional(),
    expense_date: date, title: text.optional(), memo: text.optional(), category: text.optional(),
    lines: z.array(expenseLine).min(1).max(250) }).strict()
    .refine(input => Boolean(input.expense_id) === Boolean(input.row_version)),
  z.object({ action: z.literal('SUBMIT'), expense_id: uuid, row_version: version }).strict(),
  z.object({ action: z.literal('APPROVE'), expense_id: uuid, row_version: version,
    budget_id: uuid, period_no: z.number().int().min(1).max(366) }).strict(),
  z.object({ action: z.literal('POST'), expense_id: uuid, row_version: version,
    payable_account_id: uuid }).strict(),
  z.object({ action: z.literal('CANCEL'), expense_id: uuid, row_version: version, reason: text }).strict(),
]);
export const expenseReadSchema = z.object({ expense_id: uuid }).strict();

export async function readExpense(ctx: FinanceContext, id: string) {
  const claim = await financeRecord(ctx, 'expense_claim', id, 'claimant_id,expense_date::text,status,document_no');
  await permission(ctx, 'read', 'expense_claim', claim.branch_id);
  const lines = await ctx.client.query<{ id: string; line_no: number; account_id: string;
    dimension_id: string | null; amount_krw: string; tax_amount_krw: string }>(`SELECT id,line_no,account_id,dimension_id,amount_krw::text,tax_amount_krw::text
    FROM app.expense_line WHERE company_id=$1 AND expense_claim_id=$2 AND cancelled_at IS NULL ORDER BY line_no`,
  [ctx.companyId, id]);
  return { ...claim, lines: lines.rows };
}

export async function manageExpense(ctx: FinanceContext, input: z.infer<typeof expenseSchema>) {
  await lockFinancePeriods(ctx.client);
  if (input.action === 'SAVE') {
    if (input.title !== undefined || input.memo !== undefined || input.category !== undefined) {
      reject('EXPENSE_METADATA_MIGRATION_REQUIRED', 503);
    }
    const scope = await financeScope(ctx);
    const old = input.expense_id ? await readExpense(ctx, input.expense_id) : null;
    const branch = old ? old.branch_id : scope.branch;
    await permission(ctx, old ? 'update' : 'create', 'expense_claim', branch);
    if (old && (old.row_version !== input.row_version || old.status !== 'DRAFT')) reject('EXPENSE_IMMUTABLE');
    if (old && old.claimant_id !== ctx.memberId) reject('FORBIDDEN', 403);
    if (old) await assertOpenDate(ctx.client, ctx.companyId, old.expense_date, branch);
    await assertOpenDate(ctx.client, ctx.companyId, input.expense_date, branch);
    const total = input.lines.reduce((sum, line) => sum + BigInt(line.amount_krw), BigInt('0'));
    money.parse(total.toString());
    // Reuse journal reference validation without inventing a balancing account.
    const first = input.lines[0].account_id;
    await validateLines(ctx, { header: { posting_date: input.expense_date, description: 'Expense' },
      lines: [...input.lines.map(line => ({ account_id: line.account_id, dimension_id: line.dimension_id,
        base_debit_amount: line.amount_krw, base_credit_amount: '0' })),
      { account_id: first, base_debit_amount: '0', base_credit_amount: total.toString() }] }, branch);
    const valid = await ctx.client.query(`SELECT id FROM app.account WHERE company_id=$1
      AND id=ANY($2::uuid[]) AND account_type='EXPENSE'`, [ctx.companyId, input.lines.map(line => line.account_id)]);
    if (new Set(valid.rows.map(row => row.id)).size !== new Set(input.lines.map(line => line.account_id)).size) {
      reject('INVALID_EXPENSE_ACCOUNT', 400);
    }
    let id = old?.id as string | undefined;
    if (!id) {
      const number = await nextDocumentNo(ctx.client, 'EXP', scope.taxUnit, input.expense_date);
      const row = await ctx.client.query(`INSERT INTO app.expense_claim
        (company_id,branch_id,tax_unit_id,document_no,claimant_id,expense_date,created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$5) RETURNING id`,
      [ctx.companyId, scope.branch, scope.taxUnit, number, ctx.memberId, input.expense_date]);
      id = row.rows[0].id;
    } else {
      await ctx.client.query(`UPDATE app.expense_claim SET expense_date=$3,updated_by=$4
        WHERE company_id=$1 AND id=$2`, [ctx.companyId, id, input.expense_date, ctx.memberId]);
      await ctx.client.query(`UPDATE app.expense_line SET cancelled_at=clock_timestamp(),cancelled_by=$4,
        cancel_reason='expense-replaced' WHERE company_id=$1 AND expense_claim_id=$2 AND line_no>$3
        AND cancelled_at IS NULL`, [ctx.companyId, id, input.lines.length, ctx.memberId]);
    }
    for (const [index, line] of input.lines.entries()) {
      await ctx.client.query(`INSERT INTO app.expense_line
        (company_id,branch_id,tax_unit_id,expense_claim_id,line_no,account_id,dimension_id,amount_krw,tax_amount_krw,created_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        ON CONFLICT (company_id,expense_claim_id,line_no) DO UPDATE SET account_id=EXCLUDED.account_id,
          dimension_id=EXCLUDED.dimension_id,amount_krw=EXCLUDED.amount_krw,tax_amount_krw=EXCLUDED.tax_amount_krw,
          cancelled_at=NULL,cancelled_by=NULL,cancel_reason=NULL,updated_by=EXCLUDED.created_by`,
      [ctx.companyId, branch, old ? old.tax_unit_id : scope.taxUnit, id, index + 1,
        line.account_id, line.dimension_id ?? null, line.amount_krw, line.tax_amount_krw, ctx.memberId]);
    }
    return readExpense(ctx, id!);
  }
  // All approvals acquire the budget lock before the claim, including competing claims.
  if (input.action === 'APPROVE') {
    await ctx.client.query("SELECT pg_advisory_xact_lock(hashtextextended('budget:' || $1::text || ':' || $2::text,0))",
      [ctx.companyId, input.budget_id]);
    const budget = await financeRecord(ctx, 'budget', input.budget_id, 'fiscal_year_id');
    await permission(ctx, 'approve', 'budget_snapshot', budget.branch_id);
  }
  const claim = await readExpense(ctx, input.expense_id);
  await permission(ctx, input.action === 'CANCEL' ? 'cancel' : input.action === 'SUBMIT' ? 'update' : 'approve',
    'expense_claim', claim.branch_id);
  if (claim.row_version !== input.row_version) reject('STALE_VERSION');
  await assertOpenDate(ctx.client, ctx.companyId, claim.expense_date, claim.branch_id);
  let status: string;
  if (input.action === 'SUBMIT') {
    if (claim.status !== 'DRAFT' || !claim.lines.length || claim.claimant_id !== ctx.memberId) reject('INVALID_EXPENSE_STATE');
    status = 'SUBMITTED';
  } else if (input.action === 'APPROVE') {
    if (claim.status !== 'SUBMITTED') reject('INVALID_EXPENSE_STATE');
    await assertApproval({ ...ctx, branchId: claim.branch_id }, claim.id, 'expense_claim');
    const result = await checkExpenseBudget(ctx.client, ctx.companyId,
      { budget_id: input.budget_id, period_no: input.period_no, expense_claim_id: claim.id });
    if (!result.allowed) reject('BUDGET_EXCEEDED');
    status = 'APPROVED';
  } else if (input.action === 'POST') {
    if (claim.status !== 'APPROVED') reject('INVALID_EXPENSE_STATE');
    const claimLines = claim.lines as Array<{ amount_krw: string; account_id: string; dimension_id: string | null }>;
    const total = claimLines.reduce((sum: bigint, line) => sum + BigInt(line.amount_krw), BigInt('0')).toString();
    const entry = await createPostedJournal({ ...ctx, branchId: claim.branch_id },
      { header: { posting_date: claim.expense_date, description: 'Expense claim' },
        lines: [...claimLines.map(line => ({ account_id: line.account_id, dimension_id: line.dimension_id,
          base_debit_amount: line.amount_krw, base_credit_amount: '0' })),
        { account_id: input.payable_account_id, base_debit_amount: '0', base_credit_amount: total }] },
      { type: 'EXPENSE', id: claim.id, key: `expense:${claim.id}` });
    await ctx.client.query(`UPDATE app.expense_claim SET updated_by=$3
      WHERE company_id=$1 AND id=$2`, [ctx.companyId, claim.id, ctx.memberId]);
    return { ...(await readExpense(ctx, claim.id)), journal_entry_id: entry.id };
  } else {
    if (!['DRAFT','SUBMITTED'].includes(claim.status)) reject('EXPENSE_IMMUTABLE');
    status = 'CANCELLED';
  }
  await ctx.client.query('UPDATE app.expense_claim SET status=$3,updated_by=$4 WHERE company_id=$1 AND id=$2',
    [ctx.companyId, claim.id, status, ctx.memberId]);
  return readExpense(ctx, claim.id);
}
