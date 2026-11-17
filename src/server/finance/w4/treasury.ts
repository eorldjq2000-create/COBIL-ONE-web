import { z } from 'zod';
import { toKstDateString } from '@/lib/kst';
import { date, financeRecord, financeScope, money, permission, positiveMoney, reject, text, uuid, version, type FinanceContext } from './schema';

const cashFlowItemSchema = z.object({
  flow_date: date,
  direction: z.enum(['IN', 'OUT']),
  certainty: z.enum(['ACTUAL', 'COMMITTED', 'FORECAST']),
  amount_krw: positiveMoney,
  source_type: text.optional(),
  source_id: uuid.optional(),
}).strict();

export const treasurySchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('CREATE_PLAN'),
    version_no: text,
    horizon_start: date,
    horizon_end: date,
  }).strict().refine(p => p.horizon_start <= p.horizon_end, { message: 'INVALID_HORIZON' }),
  z.object({
    action: z.literal('ADD_ITEMS'),
    cash_flow_plan_id: uuid,
    items: z.array(cashFlowItemSchema).min(1).max(200),
  }).strict(),
  z.object({
    action: z.literal('CONFIRM_PLAN'),
    cash_flow_plan_id: uuid,
    row_version: version,
  }).strict(),
]);

export const treasuryReadSchema = z.object({
  kind: z.enum(['SUMMARY', 'PLAN', 'FORECAST']),
  plan_id: uuid.optional(),
  as_of_date: date.optional(),
}).strict();

export async function readTreasury(ctx: FinanceContext, input: z.infer<typeof treasuryReadSchema>) {
  await permission(ctx, 'read', 'cash_flow_plan');
  if (input.kind === 'PLAN') {
    const plan = input.plan_id
      ? await financeRecord(ctx, 'cash_flow_plan', input.plan_id, 'version_no,horizon_start::text,horizon_end::text,status')
      : (await ctx.client.query(`SELECT id,branch_id,tax_unit_id,version_no,horizon_start::text,horizon_end::text,status,row_version::text
           FROM app.cash_flow_plan WHERE company_id=$1 AND cancelled_at IS NULL ORDER BY created_at DESC LIMIT 1`, [ctx.companyId])).rows[0];
    if (!plan) return { plan: null, items: [] };
    const items = await ctx.client.query(`SELECT id,flow_date::text,direction,certainty,amount_krw::text,source_type,source_id
      FROM app.cash_flow_item WHERE company_id=$1 AND cash_flow_plan_id=$2 AND cancelled_at IS NULL ORDER BY flow_date`,
      [ctx.companyId, plan.id]);
    return { plan, items: items.rows };
  }

  const asOf = input.as_of_date ?? toKstDateString();
  const balRes = await ctx.client.query(`SELECT COALESCE(SUM(jl.base_debit_amount - jl.base_credit_amount), 0)::text AS cash_balance
    FROM app.journal_line jl
    JOIN app.journal_entry je ON je.id = jl.journal_entry_id
    JOIN app.account a ON a.id = jl.account_id
    WHERE je.company_id = $1 AND je.status = 'POSTED' AND je.cancelled_at IS NULL AND jl.cancelled_at IS NULL
      AND a.account_type = 'ASSET' AND a.code LIKE '10%' AND je.posting_date <= $2`,
    [ctx.companyId, asOf]);
  const openingCash = balRes.rows[0].cash_balance;

  if (input.kind === 'SUMMARY') {
    const flowRes = await ctx.client.query(`SELECT
        COALESCE(SUM(CASE WHEN direction='IN' THEN amount_krw ELSE 0 END), 0)::text AS planned_in,
        COALESCE(SUM(CASE WHEN direction='OUT' THEN amount_krw ELSE 0 END), 0)::text AS planned_out
      FROM app.cash_flow_item WHERE company_id=$1 AND flow_date >= $2 AND cancelled_at IS NULL`,
      [ctx.companyId, asOf]);
    return { as_of_date: asOf, cash_balance: openingCash, planned_in: flowRes.rows[0].planned_in, planned_out: flowRes.rows[0].planned_out };
  }

  // FORECAST
  const items = await ctx.client.query(`SELECT flow_date::text, direction, certainty, amount_krw::text
    FROM app.cash_flow_item WHERE company_id=$1 AND flow_date >= $2 AND cancelled_at IS NULL ORDER BY flow_date`,
    [ctx.companyId, asOf]);
  let running = BigInt(openingCash);
  const timeline = items.rows.map(row => {
    const amt = BigInt(row.amount_krw);
    running = row.direction === 'IN' ? running + amt : running - amt;
    return { ...row, projected_balance: running.toString() };
  });
  return { as_of_date: asOf, initial_balance: openingCash, timeline };
}

export async function manageTreasury(ctx: FinanceContext, input: z.infer<typeof treasurySchema>) {
  if (input.action === 'CREATE_PLAN') {
    await permission(ctx, 'create', 'cash_flow_plan');
    const scope = await financeScope(ctx);
    const res = await ctx.client.query(`INSERT INTO app.cash_flow_plan
        (company_id,branch_id,tax_unit_id,version_no,horizon_start,horizon_end,status,created_by,updated_by)
      VALUES ($1,$2,$3,$4,$5,$6,'DRAFT',$7,$7)
      RETURNING id,version_no,horizon_start::text,horizon_end::text,status,row_version::text`,
      [ctx.companyId, scope.branch, scope.taxUnit, input.version_no, input.horizon_start, input.horizon_end, ctx.memberId]);
    return res.rows[0];
  }

  const plan = await financeRecord(ctx, 'cash_flow_plan', input.cash_flow_plan_id, 'version_no,status,horizon_start::text,horizon_end::text');
  await permission(ctx, 'update', 'cash_flow_plan', plan.branch_id);

  if (input.action === 'ADD_ITEMS') {
    if (plan.status !== 'DRAFT') reject('PLAN_IMMUTABLE');
    for (const item of input.items) {
      if (item.flow_date < plan.horizon_start || item.flow_date > plan.horizon_end) reject('OUT_OF_HORIZON', 400);
      await ctx.client.query(`INSERT INTO app.cash_flow_item
          (company_id,branch_id,tax_unit_id,cash_flow_plan_id,flow_date,direction,certainty,amount_krw,source_type,source_id,created_by,updated_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)`,
        [ctx.companyId, plan.branch_id, plan.tax_unit_id, plan.id, item.flow_date, item.direction, item.certainty,
         item.amount_krw, item.source_type ?? null, item.source_id ?? null, ctx.memberId]);
    }
    return readTreasury(ctx, { kind: 'PLAN', plan_id: plan.id });
  }

  // CONFIRM_PLAN
  if (plan.row_version !== input.row_version) reject('STALE_VERSION');
  await ctx.client.query(`UPDATE app.cash_flow_plan SET status='CONFIRMED',updated_by=$3 WHERE company_id=$1 AND id=$2`,
    [ctx.companyId, plan.id, ctx.memberId]);
  return readTreasury(ctx, { kind: 'PLAN', plan_id: plan.id });
}
