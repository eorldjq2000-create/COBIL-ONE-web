import crypto from 'node:crypto';
import { nextDocumentNo } from '@/server/db/documentNo';
import { assertOpenDate, lockFinancePeriods } from './period';
import { journalSchema, permission, reject, type FinanceContext, type JournalInput,
  type JournalLine, type JournalSource } from './schema';
import { readJournal } from './read';

export async function validateLines(ctx: FinanceContext, input: JournalInput, branch: string | null) {
  const parsed = journalSchema.safeParse(input);
  if (!parsed.success) reject('INVALID_JOURNAL', 400);
  const date = input.header.posting_date;
  const ids = [...new Set(input.lines.map(line => line.account_id))].sort();
  const accounts = await ctx.client.query(`SELECT id,branch_id,status,valid_from::text,valid_to::text,cancelled_at
    FROM app.account WHERE company_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR SHARE`, [ctx.companyId, ids]);
  if (accounts.rows.length !== ids.length || accounts.rows.some(row => row.cancelled_at || row.status !== 'ACTIVE'
    || row.valid_from > date || (row.valid_to && row.valid_to < date)
    || (row.branch_id && row.branch_id !== branch))) reject('INVALID_ACCOUNT', 400);
  for (const [column, table] of [['dimension_id', 'accounting_dimension'], ['party_id', 'party']] as const) {
    const refs = [...new Set(input.lines.flatMap(line => line[column] ? [line[column]!] : []))].sort();
    if (!refs.length) continue;
    const rows = await ctx.client.query(`SELECT id,branch_id,cancelled_at${table === 'accounting_dimension'
      ? ',valid_from::text,valid_to::text' : ',status'} FROM app.${table}
      WHERE company_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR SHARE`, [ctx.companyId, refs]);
    if (rows.rows.length !== refs.length || rows.rows.some(row => row.cancelled_at ||
      (row.branch_id && row.branch_id !== branch) || (table === 'party' ? row.status !== 'ACTIVE'
        : row.valid_from > date || (row.valid_to && row.valid_to < date)))) reject('INVALID_REFERENCE', 400);
  }
}

export async function insertLines(ctx: FinanceContext, id: string, branch: string | null,
  taxUnit: string | null, lines: JournalLine[]) {
  let no = 0;
  for (const line of lines) {
    await ctx.client.query(`INSERT INTO app.journal_line
      (company_id,branch_id,tax_unit_id,journal_entry_id,line_no,account_id,dimension_id,party_id,
        base_debit_amount,base_credit_amount,memo,created_by,updated_by)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12)
      ON CONFLICT (company_id,journal_entry_id,line_no) DO UPDATE SET
        account_id=EXCLUDED.account_id,dimension_id=EXCLUDED.dimension_id,party_id=EXCLUDED.party_id,
        base_debit_amount=EXCLUDED.base_debit_amount,base_credit_amount=EXCLUDED.base_credit_amount,
        memo=EXCLUDED.memo,cancelled_at=NULL,cancelled_by=NULL,cancel_reason=NULL,
        updated_by=EXCLUDED.updated_by`,
    [ctx.companyId, branch, taxUnit, id, ++no, line.account_id, line.dimension_id ?? null,
      line.party_id ?? null, line.base_debit_amount, line.base_credit_amount, line.memo ?? null, ctx.memberId]);
  }
}

export async function createJournal(ctx: FinanceContext, input: JournalInput,
  source?: JournalSource, reversalOf: string | null = null, scope?: { branch: string | null; taxUnit: string | null }) {
  const parsed = journalSchema.parse(input);
  await lockFinancePeriods(ctx.client);
  const branch = scope ? scope.branch : ctx.branchId ?? null;
  await permission(ctx, 'create', 'journal_entry', branch);
  await assertOpenDate(ctx.client, ctx.companyId, parsed.header.posting_date, branch);
  await validateLines(ctx, parsed, branch);
  let taxUnit = scope?.taxUnit ?? null;
  if (branch) {
    const result = await ctx.client.query(`SELECT tax_unit_id FROM app.branch
      WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL AND status='ACTIVE' FOR SHARE`, [ctx.companyId, branch]);
    if (!result.rows[0]) reject('INVALID_BRANCH', 403);
    taxUnit = result.rows[0].tax_unit_id;
  }
  const id = crypto.randomUUID();
  const number = await nextDocumentNo(ctx.client, 'JRN', taxUnit, parsed.header.posting_date);
  const key = source?.key ?? ctx.idempotencyKey;
  if (!key) reject('IDEMPOTENCY_KEY_REQUIRED', 400);
  await ctx.client.query(`INSERT INTO app.journal_entry
    (id,company_id,branch_id,tax_unit_id,document_no,posting_date,description,status,
      source_type,source_id,reversal_of_id,idempotency_key,created_by,updated_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,'DRAFT',$8,$9,$10,$11,$12,$12)`,
  [id, ctx.companyId, branch, taxUnit, number, parsed.header.posting_date, parsed.header.description,
    source?.type ?? 'MANUAL', source?.id ?? null, reversalOf, key, ctx.memberId]);
  await insertLines(ctx, id, branch, taxUnit, parsed.lines);
  return readJournal(ctx, id);
}

export async function replaceJournal(ctx: FinanceContext, id: string, rowVersion: string, input: JournalInput) {
  await lockFinancePeriods(ctx.client);
  const old = await readJournal(ctx, id, true);
  await permission(ctx, 'update', 'journal_entry', old.branch_id);
  if (old.status !== 'DRAFT' || old.source_type !== 'MANUAL') reject('JOURNAL_IMMUTABLE');
  if (old.row_version !== rowVersion) reject('STALE_VERSION');
  await assertOpenDate(ctx.client, ctx.companyId, old.posting_date, old.branch_id);
  await assertOpenDate(ctx.client, ctx.companyId, input.header.posting_date, old.branch_id);
  await validateLines(ctx, input, old.branch_id);
  await ctx.client.query(`UPDATE app.journal_line SET cancelled_at=clock_timestamp(),cancelled_by=$4,
    cancel_reason='journal-replaced',updated_by=$4
    WHERE company_id=$1 AND journal_entry_id=$2 AND line_no>$3 AND cancelled_at IS NULL`,
  [ctx.companyId, id, input.lines.length, ctx.memberId]);
  await ctx.client.query(`UPDATE app.journal_entry SET posting_date=$3,description=$4,updated_by=$5
    WHERE company_id=$1 AND id=$2`, [ctx.companyId, id, input.header.posting_date, input.header.description, ctx.memberId]);
  await insertLines(ctx, id, old.branch_id, old.tax_unit_id, input.lines);
  return readJournal(ctx, id);
}
