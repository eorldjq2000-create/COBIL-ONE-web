import { z } from 'zod';
import { confirmJournal } from './confirm';
import { lockFinancePeriods } from './period';
import { date, permission, reject, text, type FinanceContext, type JournalSource } from './schema';
import { createJournal } from './write';

const openingLineSchema = z.object({
  account_code: text,
  account_name: z.string().trim().max(500).nullable().optional(),
  debit: z.number().int().min(0),
  credit: z.number().int().min(0),
  memo: z.string().trim().max(500).nullable().optional(),
}).strict();

export const openingBalanceSchema = z.object({
  base_date: date,
  lines: z.array(openingLineSchema).min(1).max(500),
  acknowledgeBalancingTo375: z.boolean().optional(),
  expectedBalancingAmount: z.number().int().min(0).optional(),
  expectedBalancingSide: z.enum(['debit', 'credit']).nullable().optional(),
}).strict();

export type OpeningBalanceInput = z.infer<typeof openingBalanceSchema>;

const ACTIVE_OPENING_SQL = `
  SELECT e.id, e.posting_date::text AS posting_date, e.description, e.created_at
  FROM app.journal_entry e
  WHERE e.company_id = $1
    AND e.source_type = 'OPENING'
    AND e.cancelled_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM app.journal_entry r
      WHERE r.company_id = $1 AND r.reversal_of_id = e.id AND r.cancelled_at IS NULL
    )
  ORDER BY e.created_at DESC
  LIMIT 1`;

export async function readOpeningBalance(ctx: FinanceContext) {
  await permission(ctx, 'read', 'journal_entry');
  const found = await ctx.client.query<{
    id: string; posting_date: string; description: string; created_at: Date;
  }>(ACTIVE_OPENING_SQL, [ctx.companyId]);

  const entry = found.rows[0];
  if (!entry) return { exists: false as const, entry: null };

  const lineRes = await ctx.client.query<{
    account_code: string;
    account_name: string;
    base_debit_amount: string;
    base_credit_amount: string;
    memo: string | null;
  }>(
    `SELECT a.code AS account_code, a.name AS account_name,
       l.base_debit_amount::text, l.base_credit_amount::text, l.memo
     FROM app.journal_line l
     JOIN app.account a ON a.company_id = l.company_id AND a.id = l.account_id
     WHERE l.company_id = $1 AND l.journal_entry_id = $2
       AND l.cancelled_at IS NULL AND a.cancelled_at IS NULL
     ORDER BY l.line_no`,
    [ctx.companyId, entry.id]
  );

  let totalDebit = BigInt('0');
  const lines = lineRes.rows.map((r) => {
    totalDebit += BigInt(r.base_debit_amount);
    return {
      account_code: r.account_code,
      account_name: r.account_name,
      debit: Number(r.base_debit_amount),
      credit: Number(r.base_credit_amount),
      memo: r.memo,
    };
  });

  return {
    exists: true as const,
    entry: {
      id: entry.id,
      date: entry.posting_date,
      total_amount: Number(totalDebit),
      description: entry.description,
      created_at: entry.created_at instanceof Date ? entry.created_at.toISOString() : String(entry.created_at),
      lines,
    },
  };
}

export async function saveOpeningBalance(ctx: FinanceContext, input: OpeningBalanceInput) {
  await permission(ctx, 'create', 'journal_entry');
  await lockFinancePeriods(ctx.client);
  await ctx.client.query("SELECT pg_advisory_xact_lock(hashtextextended('opening:' || $1::text, 0))", [ctx.companyId]);

  const existing = await ctx.client.query<{ id: string }>(ACTIVE_OPENING_SQL, [ctx.companyId]);
  if (existing.rows.length > 0) reject('OPENING_EXISTS', 409);

  let totalDebit = BigInt('0');
  let totalCredit = BigInt('0');
  for (const line of input.lines) {
    if ((line.debit > 0) === (line.credit > 0)) reject('INVALID_JOURNAL_LINE', 400);
    totalDebit += BigInt(line.debit);
    totalCredit += BigInt(line.credit);
  }

  const lines = input.lines.map((l) => ({
    account_code: l.account_code,
    debit: BigInt(l.debit),
    credit: BigInt(l.credit),
    memo: l.memo?.trim() || null,
  }));

  if (totalDebit !== totalCredit) {
    if (input.acknowledgeBalancingTo375 !== true) reject('BALANCING_ACK_REQUIRED', 400);
    const diff = totalDebit > totalCredit ? totalDebit - totalCredit : totalCredit - totalDebit;
    const side = totalDebit > totalCredit ? 'credit' : 'debit';
    if (input.expectedBalancingAmount !== undefined && BigInt(input.expectedBalancingAmount) !== diff) {
      reject('BALANCING_ACK_REQUIRED', 400);
    }
    if (input.expectedBalancingSide != null && input.expectedBalancingSide !== side) {
      reject('BALANCING_ACK_REQUIRED', 400);
    }
    lines.push({
      account_code: '375',
      debit: side === 'debit' ? diff : BigInt('0'),
      credit: side === 'credit' ? diff : BigInt('0'),
      memo: '기초잔액 차액 대체',
    });
  }

  const codes = [...new Set(lines.map((l) => l.account_code))];
  const accRes = await ctx.client.query<{ id: string; code: string }>(
    `SELECT id, code FROM app.account
     WHERE company_id = $1 AND code = ANY($2::text[]) AND cancelled_at IS NULL`,
    [ctx.companyId, codes]
  );
  const accountMap = new Map(accRes.rows.map((r) => [r.code, r.id]));
  if (codes.some((c) => !accountMap.has(c))) reject('ACCOUNT_NOT_FOUND', 400);

  const mappedLines = lines.map((l) => ({
    account_id: accountMap.get(l.account_code)!,
    base_debit_amount: l.debit.toString(),
    base_credit_amount: l.credit.toString(),
    memo: l.memo,
  }));

  const source = {
    type: 'OPENING',
    key: ctx.idempotencyKey || `opening:${ctx.companyId}:${input.base_date}`,
  } as unknown as JournalSource;

  const created = await createJournal(
    ctx,
    { header: { posting_date: input.base_date, description: '기초잔액 이관' }, lines: mappedLines },
    source
  );
  const confirmed = await confirmJournal(ctx, created.id, created.row_version);
  const totalAmount = totalDebit >= totalCredit ? totalDebit : totalCredit;

  return {
    exists: true as const,
    entry: {
      id: confirmed.id,
      date: input.base_date,
      total_amount: Number(totalAmount),
      description: '기초잔액 이관',
    },
  };
}
