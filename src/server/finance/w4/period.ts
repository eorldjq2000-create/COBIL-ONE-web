import { z } from 'zod';
import type { PoolClient } from 'pg';
import { date, permission, reject, text, uuid, version, type FinanceContext } from './schema';
import { createJournal } from './write';
import { confirmJournal } from './confirm';

export async function lockFinancePeriods(client: PoolClient, exclusive = false) {
  await client.query(`LOCK TABLE app.fiscal_year,app.accounting_period,app.module_closing_lock
    IN ${exclusive ? 'SHARE ROW EXCLUSIVE' : 'SHARE'} MODE`);
}

export async function assertOpenDate(client: PoolClient, company: string, day: string, branch: string | null) {
  if (!date.safeParse(day).success) reject('INVALID_DATE', 400);
  const periods = await client.query(`SELECT p.status,p.cancelled_at,f.status AS year_status,
      f.cancelled_at AS year_cancelled FROM app.accounting_period p JOIN app.fiscal_year f
      ON f.company_id=p.company_id AND f.id=p.fiscal_year_id
    WHERE p.company_id=$1 AND $2::date BETWEEN p.starts_on AND p.ends_on
      AND $2::date BETWEEN f.starts_on AND f.ends_on
      AND p.starts_on>=f.starts_on AND p.ends_on<=f.ends_on
      AND (p.branch_id IS NULL OR p.branch_id=$3) AND (f.branch_id IS NULL OR f.branch_id=$3)`,
  [company, day, branch]);
  if (periods.rows.length !== 1 || periods.rows.some(row => row.status !== 'OPEN' || row.year_status !== 'OPEN'
    || row.cancelled_at || row.year_cancelled)) reject('PERIOD_CLOSED');
  const locks = await client.query(`SELECT id FROM app.module_closing_lock WHERE company_id=$1
    AND is_locked AND cancelled_at IS NULL AND module_type='ACCOUNTING'
    AND lock_year_month=date_trunc('month',$2::date)::date AND (branch_id IS NULL OR branch_id=$3)`,
  [company, day, branch]);
  if (locks.rowCount) reject('PERIOD_CLOSED');
}

const periodFields = { period_id: uuid, row_version: version, reason: text };
export const periodSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('CHECK'), ...periodFields }).strict(),
  z.object({ action: z.literal('CLOSE'), ...periodFields }).strict(),
  z.object({ action: z.literal('REOPEN'), ...periodFields }).strict(),
  z.object({ action: z.literal('TRANSFER'), ...periodFields, retained_earnings_account_id: uuid }).strict(),
]);

export async function managePeriod(ctx: FinanceContext, input: z.infer<typeof periodSchema>) {
  await lockFinancePeriods(ctx.client, true);
  await ctx.client.query('LOCK TABLE app.journal_entry IN SHARE MODE');
  const found = await ctx.client.query(`SELECT p.id,p.branch_id,p.tax_unit_id,p.row_version::text,p.status,
      p.starts_on::text,p.ends_on::text,f.status AS year_status FROM app.accounting_period p
    JOIN app.fiscal_year f ON f.company_id=p.company_id AND f.id=p.fiscal_year_id
    WHERE p.company_id=$1 AND p.id=$2 AND p.cancelled_at IS NULL AND f.cancelled_at IS NULL
      AND ($3::uuid IS NULL OR p.branch_id=$3) FOR UPDATE OF p`,
  [ctx.companyId, input.period_id, ctx.branchId ?? null]);
  const period = found.rows[0];
  if (!period) reject('NOT_FOUND', 404);
  await permission(ctx, input.action === 'CHECK' ? 'read' : input.action === 'REOPEN' ? 'reopen' : 'approve',
    'accounting_period', period.branch_id);
  if (period.row_version !== input.row_version) reject('STALE_VERSION');
  const result = await ctx.client.query(`SELECT count(*) FILTER (WHERE status='DRAFT')::int AS drafts
    FROM app.journal_entry WHERE company_id=$1 AND posting_date BETWEEN $2 AND $3
      AND cancelled_at IS NULL AND ($4::uuid IS NULL OR branch_id=$4)`,
  [ctx.companyId, period.starts_on, period.ends_on, period.branch_id]);
  const drafts = result.rows[0].drafts;
  if (input.action === 'CHECK') return { id: period.id, status: period.status, drafts,
    can_close: period.status === 'OPEN' && period.year_status === 'OPEN' && drafts === 0 };
  if (period.year_status !== 'OPEN') reject('YEAR_CLOSED');
  if (input.action === 'TRANSFER') {
    if (period.status !== 'OPEN' || drafts) reject('PERIOD_NOT_READY');
    const equity = await ctx.client.query(`SELECT id FROM app.account WHERE company_id=$1 AND id=$2
      AND account_type='EQUITY' AND cancelled_at IS NULL AND status='ACTIVE' FOR SHARE`,
    [ctx.companyId, input.retained_earnings_account_id]);
    if (!equity.rows.length) reject('INVALID_EQUITY_ACCOUNT', 400);
    const existing = await ctx.client.query(`SELECT id FROM app.journal_entry WHERE company_id=$1
      AND source_type='PERIOD_CLOSE' AND source_id=$2 AND cancelled_at IS NULL`, [ctx.companyId, period.id]);
    if (existing.rows.length) reject('ALREADY_TRANSFERRED');
    const balances = await ctx.client.query(`SELECT l.account_id,
      sum(l.base_debit_amount::numeric-l.base_credit_amount)::text AS balance
      FROM app.journal_line l JOIN app.journal_entry j ON j.company_id=l.company_id AND j.id=l.journal_entry_id
      JOIN app.account a ON a.company_id=l.company_id AND a.id=l.account_id
      WHERE j.company_id=$1 AND j.status='POSTED' AND j.cancelled_at IS NULL AND l.cancelled_at IS NULL
        AND j.posting_date BETWEEN $2 AND $3 AND ($4::uuid IS NULL OR j.branch_id=$4)
        AND a.account_type IN ('REVENUE','EXPENSE') GROUP BY l.account_id
      HAVING sum(l.base_debit_amount::numeric-l.base_credit_amount)<>0`,
    [ctx.companyId, period.starts_on, period.ends_on, period.branch_id]);
    let net = BigInt('0');
    const lines = balances.rows.map(row => {
      const balance = BigInt(row.balance);
      net += balance;
      return { account_id: row.account_id as string,
        base_debit_amount: balance < BigInt('0') ? (-balance).toString() : '0',
        base_credit_amount: balance > BigInt('0') ? balance.toString() : '0' };
    });
    if (net !== BigInt('0')) lines.push({ account_id: input.retained_earnings_account_id,
      base_debit_amount: net > BigInt('0') ? net.toString() : '0', base_credit_amount: net < BigInt('0') ? (-net).toString() : '0' });
    if (lines.length < 2) reject('NO_EARNINGS');
    const entry = await createJournal(ctx, { header: { posting_date: period.ends_on, description: input.reason }, lines },
      { type: 'PERIOD_CLOSE', id: period.id, key: `period-close:${period.id}` }, null,
      { branch: period.branch_id, taxUnit: period.tax_unit_id });
    return confirmJournal(ctx, entry.id, entry.row_version);
  }
  const closing = input.action === 'CLOSE';
  if (period.status !== (closing ? 'OPEN' : 'CLOSED')) reject('INVALID_PERIOD_STATE');
  if (closing && drafts) reject('UNPOSTED_JOURNALS');
  await ctx.client.query(`UPDATE app.accounting_period SET status=$3,
    closed_at=CASE WHEN $3='CLOSED' THEN clock_timestamp() ELSE closed_at END,
    closed_by=CASE WHEN $3='CLOSED' THEN $4 ELSE closed_by END,
    reopened_at=CASE WHEN $3='OPEN' THEN clock_timestamp() ELSE reopened_at END,
    reopen_reason=$5,updated_by=$4 WHERE company_id=$1 AND id=$2`,
  [ctx.companyId, period.id, closing ? 'CLOSED' : 'OPEN', ctx.memberId, input.reason]);
  return { id: period.id, status: closing ? 'CLOSED' : 'OPEN', row_version: (BigInt(period.row_version) + BigInt('1')).toString() };
}
