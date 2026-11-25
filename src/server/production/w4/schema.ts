import { z } from 'zod';
import type { QueryResultRow } from 'pg';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { can, type PermissionGrant } from '@/server/authz/can';
import { validDate } from '@/server/engines/crp/calcBuckets';
import { quantity } from '@/server/engines/mrp/calcNumeric';
import { quoteIdent } from '@/server/resources/sql';
import { todayKst } from '@/server/time/kstDate';
import { defineRoute } from '@/server/http/defineRoute';
import type { RouteDefinition } from '@/server/http/types';

export const uuid = z.string().uuid().transform((value) => value.toLowerCase());
export const date = z.string().refine(validDate);
export const instant = z.string().datetime({ offset: true });
export const text = z.string().trim().min(1).max(200);
export const version = z.union([
  z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).transform(String),
  z.string().regex(/^[1-9]\d{0,18}$/).refine((value) => BigInt(value) <= BigInt('9223372036854775807')),
]);
export const nonnegative = z.string().regex(/^\d{1,14}(\.\d{1,6})?$/);
export const positive = nonnegative.refine((value) => {
  try { return quantity(value) > BigInt(0); } catch { return false; }
});
export const ratio = nonnegative.refine((value) => {
  try { return quantity(value) <= BigInt(1000000); } catch { return false; }
});
export const minutes = z.string().regex(/^\d{1,16}(\.\d{1,4})?$/);
export type Context = RouteContext<unknown>;

export function conflict(code: string): never {
  throw new HttpError(409, code, '생산 자료의 상태·버전·수량을 확인해 주세요');
}
export function unavailable(code: string): never {
  throw new HttpError(503, code, '필수 원장 연동이 준비되지 않았습니다');
}
export function assertScope(ctx: Context) {
  if (!uuid.safeParse(ctx.companyId).success ||
      (ctx.branchId != null && !uuid.safeParse(ctx.branchId).success)) {
    throw new HttpError(400, 'INVALID_SCOPE', '회사와 지점 식별자를 확인해 주세요');
  }
}
export async function permission(ctx: Context, action: string, resource: string) {
  assertScope(ctx);
  const grants = await ctx.client.query<PermissionGrant>(`SELECT company_id,member_id,action,
    resource_type,scope_type,scope_id,valid_from,valid_to,cancelled_at FROM app.permission_grant
    WHERE company_id=$1 AND member_id=$2 AND cancelled_at IS NULL
    AND valid_from<=clock_timestamp() AND (valid_to IS NULL OR valid_to>clock_timestamp())`,
  [ctx.companyId, ctx.memberId]);
  if (!can({ id: ctx.memberId, companyId: ctx.companyId, branchId: ctx.branchId }, action,
    { type: resource, companyId: ctx.companyId, branchId: ctx.branchId }, grants.rows)) {
    throw new HttpError(403, 'FORBIDDEN', '요청 작업을 수행할 권한이 없습니다');
  }
}

const tables = ['bom', 'routing', 'demand_forecast', 'mps_plan', 'mrp_run', 'mrp_requirement',
  'crp_run', 'production_order', 'production_material', 'production_output',
  'engineering_change_order', 'subcontract_order', 'equipment', 'tooling',
  'downtime_event', 'maintenance_plan', 'maintenance_work_order', 'cost_run'] as const;
type Table = typeof tables[number];
type Row = QueryResultRow & { id: string; row_version: string; status: string };
export async function lockRow<T extends Row = Row>(ctx: Context, table: Table, id: string,
  expected?: string, columns = ''): Promise<T> {
  assertScope(ctx);
  const parsed = uuid.safeParse(id);
  if (!parsed.success) throw new HttpError(400, 'INVALID_ID', '행 식별자를 확인해 주세요');
  const result = await ctx.client.query<T>(`SELECT id,row_version::text,status${columns ? `,${columns}` : ''}
    FROM app.${quoteIdent(table)} WHERE company_id=$1 AND id=$2
    AND branch_id IS NOT DISTINCT FROM $3::uuid AND cancelled_at IS NULL FOR UPDATE`,
  [ctx.companyId, parsed.data, ctx.branchId ?? null]);
  const row = result.rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', '행을 찾을 수 없습니다');
  if (expected !== undefined && row.row_version !== expected) conflict('STALE_VERSION');
  return row;
}

export async function assertItem(ctx: Context, id: string, uom?: string) {
  const result = await ctx.client.query(`SELECT id,base_uom_id FROM app.item
    WHERE company_id=$1 AND id=$2 AND (branch_id IS NULL OR branch_id=$3::uuid)
    AND status='ACTIVE' AND cancelled_at IS NULL FOR SHARE`, [ctx.companyId, id, ctx.branchId ?? null]);
  if (!result.rows.length || (uom !== undefined && result.rows[0].base_uom_id !== uom)) {
    conflict('ITEM_OR_UOM_INVALID');
  }
}

export async function saveDraft(ctx: Context, table: Table, id: string, expected: string | undefined,
  fields: Record<string, unknown>, documentType?: string, editable = ['DRAFT']) {
  assertScope(ctx);
  await ctx.client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`${ctx.companyId}:${table}:${id}`]);
  const found = await ctx.client.query(`SELECT id FROM app.${quoteIdent(table)} WHERE id=$1`, [id]);
  const keys = Object.keys(fields);
  if (found.rows.length) {
    const row = await lockRow(ctx, table, id, expected);
    if (expected === undefined) conflict('ROW_VERSION_REQUIRED');
    if (!editable.includes(row.status)) conflict('PARENT_IMMUTABLE');
    return (await ctx.client.query(`UPDATE app.${quoteIdent(table)} SET
      ${keys.map((key, index) => `${quoteIdent(key)}=$${index + 3}`).join(',')},
      updated_by=$2,updated_at=clock_timestamp(),row_version=row_version+1
      WHERE id=$1 RETURNING id,status,row_version::text`, [id, ctx.memberId, ...Object.values(fields)])).rows[0];
  }
  if (expected !== undefined) throw new HttpError(404, 'NOT_FOUND', '행을 찾을 수 없습니다');
  const data = { id, company_id: ctx.companyId, branch_id: ctx.branchId ?? null,
    created_by: ctx.memberId, updated_by: ctx.memberId, ...fields };
  if (documentType) {
    const number = await ctx.client.query('SELECT app.next_document_no($1,NULL,$2::date) AS n', [documentType, todayKst()]);
    Object.assign(data, { document_no: number.rows[0].n });
  }
  const columns = Object.keys(data);
  return (await ctx.client.query(`INSERT INTO app.${quoteIdent(table)}
    (${columns.map(quoteIdent).join(',')}) VALUES (${columns.map((_, index) => `$${index + 1}`).join(',')})
    RETURNING id,status,row_version::text`, Object.values(data))).rows[0];
}

const childTables = ['bom_component', 'routing_operation', 'forecast_bucket', 'mps_item',
  'eco_impact', 'drawing_revision', 'subcontract_order_line'] as const;
export async function replaceChildren(ctx: Context, table: typeof childTables[number],
  parentColumn: string, parent: string, rows: Record<string, unknown>[]) {
  const ids = rows.map((row) => row.id);
  if (new Set(ids).size !== ids.length) conflict('DUPLICATE_ROW');
  await ctx.client.query(`UPDATE app.${quoteIdent(table)} SET cancelled_at=clock_timestamp(),
    cancelled_by=$4,cancel_reason='DRAFT_REPLACED',updated_by=$4,row_version=row_version+1
    WHERE company_id=$1 AND ${quoteIdent(parentColumn)}=$2 AND NOT(id=ANY($3::uuid[]))
    AND branch_id IS NOT DISTINCT FROM $5::uuid AND cancelled_at IS NULL`,
  [ctx.companyId, parent, ids, ctx.memberId, ctx.branchId ?? null]);
  for (const row of rows) {
    const data = { ...row, [parentColumn]: parent, company_id: ctx.companyId,
      branch_id: ctx.branchId ?? null, created_by: ctx.memberId, updated_by: ctx.memberId };
    const keys = Object.keys(data);
    const mutable = keys.filter((key) => !['id', 'created_by', 'company_id', 'branch_id', parentColumn].includes(key));
    const result = await ctx.client.query(`INSERT INTO app.${quoteIdent(table)} AS existing
      (${keys.map(quoteIdent).join(',')}) VALUES (${keys.map((_, index) => `$${index + 1}`).join(',')})
      ON CONFLICT(id) DO UPDATE SET ${mutable.map((key) => `${quoteIdent(key)}=excluded.${quoteIdent(key)}`).join(',')},
        cancelled_at=NULL,cancelled_by=NULL,cancel_reason=NULL,updated_at=clock_timestamp(),row_version=existing.row_version+1
      WHERE existing.company_id=excluded.company_id AND existing.${quoteIdent(parentColumn)}=excluded.${quoteIdent(parentColumn)}
        AND existing.branch_id IS NOT DISTINCT FROM excluded.branch_id RETURNING id`, Object.values(data));
    if (result.rowCount !== 1) conflict('ROW_OWNER_MISMATCH');
  }
}

export async function assertOpenPeriod(ctx: Context, day: string) {
  await ctx.client.query('LOCK TABLE app.accounting_period,app.module_closing_lock IN SHARE MODE NOWAIT');
  const periods = await ctx.client.query(`SELECT status FROM app.accounting_period
    WHERE company_id=$1 AND starts_on<=$2::date AND ends_on>=$2::date
    AND cancelled_at IS NULL ORDER BY id FOR SHARE`, [ctx.companyId, day]);
  if (!periods.rows.length || periods.rows.some((row) => row.status !== 'OPEN')) conflict('PERIOD_CLOSED');
  const closing = await ctx.client.query(`SELECT id FROM app.module_closing_lock
    WHERE company_id=$1 AND module_type IN ('INVENTORY','ACCOUNTING') AND is_locked
    AND lock_year_month=date_trunc('month',$2::date)::date AND cancelled_at IS NULL`, [ctx.companyId, day]);
  if (closing.rows.length) conflict('PERIOD_CLOSED');
}

// Scope and route identity must also protect cached responses, before handler authorization.
export function productionRoute<T>(definition: RouteDefinition<T> & {
  schema: z.ZodType<T>;
  access: (input: T) => { action: string; resourceType: string };
}) {
  const { access, ...base } = definition;
  return async (req: Request, context?: { params?: Promise<Record<string, string>> }) => {
    const company = uuid.safeParse(req.headers.get('x-company-id'));
    const branchHeader = req.headers.get('x-branch-id');
    const branch = branchHeader === null ? null : uuid.safeParse(branchHeader);
    const headers = new Headers(req.headers);
    if (company.success) headers.set('x-company-id', company.data);
    if (branch?.success) headers.set('x-branch-id', branch.data);
    const key = headers.get('idempotency-key');
    if (key) headers.set('idempotency-key', `${req.method}:${new URL(req.url).pathname}:${
      branch?.success ? branch.data : 'HQ'}:${key}`);
    const hasBody = !['GET', 'HEAD'].includes(req.method);
    const bodyText = hasBody ? await req.text() : undefined;
    let raw: unknown = hasBody ? undefined : Object.fromEntries(new URL(req.url).searchParams);
    if (hasBody) {
      if (!bodyText?.trim()) raw = {};
      else {
        try { raw = JSON.parse(bodyText); } catch { raw = undefined; }
      }
    }
    const parsed = base.schema.safeParse(raw);
    const handler = defineRoute({
      ...base, ...(parsed.success ? access(parsed.data) : {}),
      schema: base.schema.refine(() => company.success && (branch === null || branch.success)),
      handler: async (ctx) => {
        try { return await base.handler(ctx); }
        catch (error) {
          if (error && typeof error === 'object' && 'code' in error &&
              ['55P03', '40P01', '40001'].includes(String(error.code))) conflict('INPUT_BUSY');
          throw error;
        }
      },
    });
    return handler(new Request(req.url, { method: req.method, headers, ...(hasBody ? { body: bodyText } : {}) }), context);
  };
}
