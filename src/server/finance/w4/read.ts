import type { z } from 'zod';
export interface JournalHeader {
  id: string; company_id: string; branch_id: string | null; tax_unit_id: string | null;
  document_no: string; posting_date: string; description: string; status: string;
  source_type: string | null; source_id: string | null; reversal_of_id: string | null;
  row_version: string; posted_at: Date | null; posted_by: string | null;
}
export interface SavedJournalLine {
  id: string; journal_entry_id: string; line_no: number; account_id: string;
  dimension_id: string | null; party_id: string | null; base_debit_amount: string;
  base_credit_amount: string; memo: string | null; account_code: string; account_name: string;
}
import { listSchema, reject, type FinanceContext } from './schema';

export const headerColumns = `id,company_id,branch_id,tax_unit_id,document_no,posting_date::text,
  description,status,source_type,source_id,reversal_of_id,row_version::text,posted_at,posted_by`;
export const lineColumns = `id,journal_entry_id,line_no,account_id,dimension_id,party_id,
  base_debit_amount::text,base_credit_amount::text,memo`;

export async function readJournal(ctx: FinanceContext, id: string, lock = false) {
  const found = await ctx.client.query<JournalHeader>(`SELECT ${headerColumns} FROM app.journal_entry
    WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL
      AND ($3::uuid IS NULL OR branch_id=$3) ${lock ? 'FOR UPDATE' : ''}`,
  [ctx.companyId, id, ctx.branchId ?? null]);
  if (!found.rows[0]) reject('NOT_FOUND', 404);
  const entry = found.rows[0];
  const lines = await ctx.client.query<SavedJournalLine>(`SELECT l.id,l.journal_entry_id,l.line_no,l.account_id,
      l.dimension_id,l.party_id,l.base_debit_amount::text,l.base_credit_amount::text,l.memo,
      a.code AS account_code,a.name AS account_name
    FROM app.journal_line l JOIN app.account a ON a.company_id=l.company_id AND a.id=l.account_id
    WHERE l.company_id=$1 AND l.journal_entry_id=$2 AND l.cancelled_at IS NULL
    ORDER BY l.line_no ${lock ? 'FOR UPDATE OF l' : ''}`, [ctx.companyId, id]);
  return { ...entry, lines: lines.rows,
    total_debit: lines.rows.reduce((sum, line) => sum + BigInt(line.base_debit_amount), BigInt('0')).toString(),
    total_credit: lines.rows.reduce((sum, line) => sum + BigInt(line.base_credit_amount), BigInt('0')).toString() };
}

export async function listJournals(ctx: FinanceContext, input: z.infer<typeof listSchema>) {
  const found = await ctx.client.query(`SELECT id FROM app.journal_entry
    WHERE company_id=$1 AND cancelled_at IS NULL AND ($2::uuid IS NULL OR source_id=$2)
      AND ($3::uuid IS NULL OR branch_id=$3) AND ($4::date IS NULL OR posting_date >= $4)
      AND ($5::date IS NULL OR posting_date <= $5) AND ($6::text IS NULL OR status=$6)
      AND ($7::uuid IS NULL OR id=$7) ORDER BY created_at DESC,id DESC LIMIT 500`,
  [ctx.companyId, input.source_id ?? null, ctx.branchId ?? null, input.from ?? null,
    input.to ?? null, input.status ?? null, input.id ?? null]);
  const items = [];
  for (const row of found.rows) items.push(await readJournal(ctx, row.id));
  return { items };
}
