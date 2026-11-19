import { z } from 'zod';
import { fetchTrialBalance } from '../ledger/trialBalanceService';
import { date, permission, uuid, type FinanceContext } from './schema';

export const statementsQuerySchema = z.object({
  type: z.enum(['TRIAL_BALANCE', 'BALANCE_SHEET', 'INCOME_STATEMENT', 'KPI', 'COMPARISON']),
  from: date,
  to: date,
  prior_from: date.optional(),
  prior_to: date.optional(),
  tax_unit_id: uuid.optional(),
  branch_id: uuid.optional(),
  format: z.enum(['JSON', 'CSV']).default('JSON'),
}).strict().refine(q => q.from <= q.to, { message: 'INVALID_DATE_RANGE' });

export async function fetchStatements(ctx: FinanceContext, query: z.infer<typeof statementsQuerySchema>) {
  await permission(ctx, 'read', 'journal_entry', query.branch_id ?? ctx.branchId ?? null);
  const branchFilter = query.branch_id ? `AND je.branch_id = '${query.branch_id}'` : '';
  const taxFilter = query.tax_unit_id ? `AND je.tax_unit_id = '${query.tax_unit_id}'` : '';

  if (query.type === 'TRIAL_BALANCE') {
    const tb = await fetchTrialBalance(ctx.client, ctx.companyId, {
      from: query.from,
      to: query.to,
      tax_unit_id: query.tax_unit_id,
    });
    if (query.format === 'CSV') {
      const header = 'account_code,name,opening_debit,opening_credit,period_debit,period_credit,closing_debit,closing_credit\n';
      const rows = tb.rows.map(r => `${r.code},${r.name},${r.opening_debit},${r.opening_credit},${r.period_debit},${r.period_credit},${r.closing_debit},${r.closing_credit}`).join('\n');
      return { csv: header + rows };
    }
    return tb;
  }

  if (query.type === 'BALANCE_SHEET') {
    const sql = `SELECT a.account_type, a.code, a.name, a.normal_side,
        COALESCE(SUM(jl.base_debit_amount), 0)::text AS debit,
        COALESCE(SUM(jl.base_credit_amount), 0)::text AS credit
      FROM app.journal_line jl
      JOIN app.journal_entry je ON je.id = jl.journal_entry_id
      JOIN app.account a ON a.id = jl.account_id
      WHERE je.company_id = $1 AND je.status = 'POSTED' AND je.posting_date <= $2
        AND je.cancelled_at IS NULL AND jl.cancelled_at IS NULL AND a.cancelled_at IS NULL
        AND a.account_type IN ('ASSET', 'LIABILITY', 'EQUITY') ${branchFilter} ${taxFilter}
      GROUP BY a.id, a.account_type, a.code, a.name, a.normal_side ORDER BY a.code`;
    const res = await ctx.client.query(sql, [ctx.companyId, query.to]);
    let totalAssets = BigInt(0), totalLiabilities = BigInt(0), totalEquity = BigInt(0);
    const sections: Record<string, any[]> = { assets: [], liabilities: [], equity: [] };
    for (const r of res.rows) {
      const net = r.normal_side === 'DEBIT' ? BigInt(r.debit) - BigInt(r.credit) : BigInt(r.credit) - BigInt(r.debit);
      const item = { code: r.code, name: r.name, balance: net.toString() };
      if (r.account_type === 'ASSET') { sections.assets.push(item); totalAssets += net; }
      else if (r.account_type === 'LIABILITY') { sections.liabilities.push(item); totalLiabilities += net; }
      else { sections.equity.push(item); totalEquity += net; }
    }
    return { as_of: query.to, sections, total_assets: totalAssets.toString(),
      total_liabilities: totalLiabilities.toString(), total_equity: totalEquity.toString() };
  }

  if (query.type === 'INCOME_STATEMENT') {
    const sql = `SELECT a.account_type, a.code, a.name,
        COALESCE(SUM(jl.base_debit_amount), 0)::text AS debit,
        COALESCE(SUM(jl.base_credit_amount), 0)::text AS credit
      FROM app.journal_line jl
      JOIN app.journal_entry je ON je.id = jl.journal_entry_id
      JOIN app.account a ON a.id = jl.account_id
      WHERE je.company_id = $1 AND je.status = 'POSTED' AND je.posting_date >= $2 AND je.posting_date <= $3
        AND je.cancelled_at IS NULL AND jl.cancelled_at IS NULL AND a.cancelled_at IS NULL
        AND a.account_type IN ('REVENUE', 'EXPENSE') ${branchFilter} ${taxFilter}
      GROUP BY a.id, a.account_type, a.code, a.name ORDER BY a.code`;
    const res = await ctx.client.query(sql, [ctx.companyId, query.from, query.to]);
    let totalRev = BigInt(0), totalExp = BigInt(0);
    const revenues: any[] = [], expenses: any[] = [];
    for (const r of res.rows) {
      if (r.account_type === 'REVENUE') {
        const net = BigInt(r.credit) - BigInt(r.debit);
        revenues.push({ code: r.code, name: r.name, amount: net.toString() });
        totalRev += net;
      } else {
        const net = BigInt(r.debit) - BigInt(r.credit);
        expenses.push({ code: r.code, name: r.name, amount: net.toString() });
        totalExp += net;
      }
    }
    return { from: query.from, to: query.to, revenues, expenses,
      total_revenue: totalRev.toString(), total_expense: totalExp.toString(), net_income: (totalRev - totalExp).toString() };
  }

  if (query.type === 'KPI') {
    const cashRes = await ctx.client.query(`SELECT
        COALESCE(SUM(jl.base_debit_amount - jl.base_credit_amount), 0)::text AS balance
      FROM app.journal_line jl JOIN app.journal_entry je ON je.id = jl.journal_entry_id
      JOIN app.account a ON a.id = jl.account_id
      WHERE je.company_id=$1 AND je.status='POSTED' AND je.posting_date<=$2 AND a.code LIKE '10%'
        AND je.cancelled_at IS NULL AND jl.cancelled_at IS NULL AND a.cancelled_at IS NULL`, [ctx.companyId, query.to]);
    const plRes = await ctx.client.query(`SELECT
        COALESCE(SUM(CASE WHEN a.account_type='REVENUE' THEN jl.base_credit_amount - jl.base_debit_amount ELSE 0 END), 0)::text AS rev,
        COALESCE(SUM(CASE WHEN a.account_type='EXPENSE' THEN jl.base_debit_amount - jl.base_credit_amount ELSE 0 END), 0)::text AS exp
      FROM app.journal_line jl JOIN app.journal_entry je ON je.id = jl.journal_entry_id
      JOIN app.account a ON a.id = jl.account_id
      WHERE je.company_id=$1 AND je.status='POSTED' AND je.posting_date>=$2 AND je.posting_date<=$3
        AND je.cancelled_at IS NULL AND jl.cancelled_at IS NULL AND a.cancelled_at IS NULL`, [ctx.companyId, query.from, query.to]);
    const branchRes = await ctx.client.query(`SELECT b.code, b.name,
        COALESCE(SUM(jl.base_debit_amount), 0)::text AS debit,
        COALESCE(SUM(jl.base_credit_amount), 0)::text AS credit
      FROM app.journal_line jl JOIN app.journal_entry je ON je.id = jl.journal_entry_id
      LEFT JOIN app.branch b ON b.id = je.branch_id
      WHERE je.company_id=$1 AND je.status='POSTED' AND je.posting_date>=$2 AND je.posting_date<=$3
        AND je.cancelled_at IS NULL AND jl.cancelled_at IS NULL
      GROUP BY b.id, b.code, b.name`, [ctx.companyId, query.from, query.to]);
    return {
      cash_kpi: { balance: cashRes.rows[0].balance },
      pl_kpi: { revenue: plRes.rows[0].rev, expense: plRes.rows[0].exp },
      branch_kpi: branchRes.rows,
    };
  }

  // COMPARISON
  const cur = await fetchTrialBalance(ctx.client, ctx.companyId, { from: query.from, to: query.to });
  const prior = query.prior_from && query.prior_to
    ? await fetchTrialBalance(ctx.client, ctx.companyId, { from: query.prior_from, to: query.prior_to })
    : null;
  return { current: cur, prior };
}
