import { z } from 'zod';
import { uuid, date, text, version, nonnegative, instant, assertItem, conflict,
  lockRow, permission, replaceChildren, saveDraft, unavailable, type Context } from './schema';
import { assertUnique } from './bomRouting';

const bucket = z.object({ id: uuid, item_id: uuid, uom_id: uuid,
  bucket_date: date, quantity: nonnegative,
  confidence: z.string().regex(/^\d{1,3}(\.\d{1,2})?$/)
    .refine((value) => Number(value) <= 100).nullable().optional() }).strict();
const item = z.object({ id: uuid, item_id: uuid, uom_id: uuid,
  bucket_date: date, planned_quantity: nonnegative }).strict();
const forecast = z.object({ action: z.literal('save_forecast'), id: uuid,
  row_version: version.optional(), version_no: text, basis_at: instant,
  algorithm_version: z.literal('manual-v1'), buckets: z.array(bucket).min(1).max(5000) }).strict();
const mps = z.object({ action: z.literal('save_mps'), id: uuid, row_version: version.optional(),
  version_no: text, forecast_id: uuid.nullable().optional(), horizon_start: date, horizon_end: date,
  items: z.array(item).min(1).max(5000),
}).strict().refine((value) => value.horizon_start <= value.horizon_end &&
  Date.parse(`${value.horizon_end}T00:00:00+09:00`) - Date.parse(`${value.horizon_start}T00:00:00+09:00`) <= 365 * 86400000);
const state = z.object({ action: z.enum(['calculate', 'confirm', 'revise']),
  kind: z.enum(['FORECAST', 'MPS']), id: uuid, row_version: version }).strict();
export const forecastMpsSchema = z.union([forecast, mps, state]);

export async function saveForecastMps(ctx: Context & { input: z.infer<typeof forecastMpsSchema> }) {
  const input = ctx.input;
  const isForecast = input.action === 'save_forecast' || ('kind' in input && input.kind === 'FORECAST');
  const table = isForecast ? 'demand_forecast' : 'mps_plan';
  await permission(ctx, input.action === 'confirm' ? 'approve' : input.row_version ? 'update' : 'create', table);
  await ctx.client.query(`LOCK TABLE app.demand_forecast,app.forecast_bucket,app.mps_plan,app.mps_item
    IN SHARE ROW EXCLUSIVE MODE NOWAIT`);
  if (input.action === 'save_forecast') {
    assertUnique(input.buckets.map((row) => row.id));
    assertUnique(input.buckets.map((row) => `${row.item_id}/${row.bucket_date}`));
    for (const row of input.buckets) await assertItem(ctx, row.item_id, row.uom_id);
    const header = await saveDraft(ctx, table, input.id, input.row_version, {
      version_no: input.version_no, basis_at: input.basis_at, algorithm_version: input.algorithm_version,
    });
    await replaceChildren(ctx, 'forecast_bucket', 'forecast_id', input.id,
      input.buckets.map(({ uom_id: _uom, ...row }) => ({ ...row, confidence: row.confidence ?? null })));
    return { header, rows_written: input.buckets.length };
  }
  if (input.action === 'save_mps') {
    const overlap = await ctx.client.query(`SELECT id FROM app.mps_plan WHERE company_id=$1
      AND branch_id IS NOT DISTINCT FROM $2::uuid AND id<>$3 AND cancelled_at IS NULL
      AND status<>'FAILED' AND horizon_start<=$5::date AND horizon_end>=$4::date`,
    [ctx.companyId, ctx.branchId ?? null, input.id, input.horizon_start, input.horizon_end]);
    if (overlap.rows.length) conflict('PLAN_PERIOD_OVERLAP');
    assertUnique(input.items.map((row) => row.id));
    assertUnique(input.items.map((row) => `${row.item_id}/${row.bucket_date}`));
    for (const row of input.items) {
      if (row.bucket_date < input.horizon_start || row.bucket_date > input.horizon_end) conflict('BUCKET_OUTSIDE_HORIZON');
      await assertItem(ctx, row.item_id, row.uom_id);
    }
    if (input.forecast_id) {
      const parent = await lockRow(ctx, 'demand_forecast', input.forecast_id);
      if (!['FROZEN', 'RELEASED'].includes(parent.status)) conflict('FORECAST_NOT_CONFIRMED');
    }
    const header = await saveDraft(ctx, 'mps_plan', input.id, input.row_version, {
      version_no: input.version_no, forecast_id: input.forecast_id ?? null,
      horizon_start: input.horizon_start, horizon_end: input.horizon_end,
    });
    await replaceChildren(ctx, 'mps_item', 'mps_plan_id', input.id,
      input.items.map(({ uom_id: _uom, ...row }) => row));
    return { header, rows_written: input.items.length };
  }
  const header = await lockRow(ctx, table, input.id, input.row_version);
  if (input.action === 'revise') unavailable('PLAN_REVISION_LINK_NOT_INTEGRATED');
  const expected = input.action === 'calculate' ? 'DRAFT' : 'CALCULATED';
  if (header.status !== expected) conflict('PLAN_STATE_INVALID');
  const child = isForecast ? 'forecast_bucket' : 'mps_item';
  const parentKey = isForecast ? 'forecast_id' : 'mps_plan_id';
  const amount = isForecast ? 'quantity' : 'planned_quantity';
  const rows = (await ctx.client.query(`SELECT item_id,bucket_date::text,${amount}::text AS quantity,
    branch_id FROM app.${child} WHERE company_id=$1 AND ${parentKey}=$2
    AND cancelled_at IS NULL ORDER BY id FOR UPDATE`, [ctx.companyId, input.id])).rows;
  if (!rows.length || rows.some((row) => row.branch_id !== (ctx.branchId ?? null) ||
      !nonnegative.safeParse(row.quantity).success)) conflict('PLAN_ROWS_INVALID');
  assertUnique(rows.map((row) => `${row.item_id}/${row.bucket_date}`));
  for (const row of rows) await assertItem(ctx, row.item_id);
  if (!isForecast) {
    const plan = (await ctx.client.query(`SELECT horizon_start::text,horizon_end::text
      FROM app.mps_plan WHERE id=$1`, [input.id])).rows[0];
    if (rows.some((row) => row.bucket_date < plan.horizon_start || row.bucket_date > plan.horizon_end)) {
      conflict('BUCKET_OUTSIDE_HORIZON');
    }
  }
  const status = input.action === 'confirm' ? 'FROZEN' : 'CALCULATED';
  const result = await ctx.client.query(`UPDATE app.${table} SET status=$2,
    row_version=row_version+1,updated_by=$3,updated_at=clock_timestamp()
    WHERE id=$1 RETURNING id,status,row_version::text`, [input.id, status, ctx.memberId]);
  return { header: result.rows[0] };
}
