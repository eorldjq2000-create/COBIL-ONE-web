import { z } from 'zod';
import type { QueryResultRow } from 'pg';
import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { can, type PermissionGrant } from '@/server/authz/can';
import { validDate } from '@/server/engines/crp/calcBuckets';
import { quantity } from '@/server/engines/mrp/calcNumeric';
import { quoteIdent } from '@/server/resources/sql';
import { todayKst } from '@/server/time/kstDate';

export const uuid = z.string().uuid().transform((value) => value.toLowerCase());
export const date = z.string().refine(validDate);
export const instant = z.string().datetime({ offset: true });
export const text = z.string().trim().min(1).max(200);
export const version = z.union([
  z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).transform(String),
  z.string().regex(/^[1-9]\d{0,18}$/).refine((value) => BigInt(value) <= BigInt('9223372036854775807')),
]);
export const nonnegative = z.string().regex(/^\d{1,14}(\.\d{1,6})?$/);
export const positive = nonnegative.refine((value) => quantity(value) > BigInt(0));
export const ratio = nonnegative.refine((value) => quantity(value) <= BigInt(1000000));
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
  fields: Record<string, unknown>, documentType?: string) {
  assertScope(ctx);
  await ctx.client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`${ctx.companyId}:${table}:${id}`]);
  const found = await ctx.client.query(`SELECT id FROM app.${quoteIdent(table)} WHERE id=$1`, [id]);
  const keys = Object.keys(fields);
  if (found.rows.length) {
    const row = await lockRow(ctx, table, id, expected);
    if (expected === undefined) conflict('ROW_VERSION_REQUIRED');
    if (row.status !== 'DRAFT') conflict('PARENT_IMMUTABLE');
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
  const periods = await ctx.client.query(`SELECT status FROM app.accounting_period
    WHERE company_id=$1 AND starts_on<=$2::date AND ends_on>=$2::date
    AND cancelled_at IS NULL ORDER BY id FOR SHARE`, [ctx.companyId, day]);
  if (!periods.rows.length || periods.rows.some((row) => row.status !== 'OPEN')) conflict('PERIOD_CLOSED');
}
