import type { RouteContext } from '@/server/http/types';
import { HttpError } from '@/server/http/errors';
import { can, type PermissionGrant } from '@/server/authz/can';
import { id as uuid } from './schemas';

const columns = {
  import_shipment: 'document_no,supplier_id,shipped_on,arrived_on',
  trade_document: 'document_no,file_object_id,extracted_fields,trade_type,document_type',
  letter_of_credit: 'lc_no,party_id,currency_code,amount::text,expires_on::text',
} as const;

export type TradeContext<T = unknown> = RouteContext<T>;
export type TradeTable = keyof typeof columns;
export interface TradeRow {
  id: string;
  branch_id: string | null;
  status: string;
  row_version: string;
  [key: string]: unknown;
}

export function unavailable(code: string): never {
  throw new HttpError(503, code, '필수 업무 연결이 준비 중입니다');
}

export function routeId(ctx: TradeContext): string {
  const parsed = uuid.safeParse(ctx.params.id);
  if (!parsed.success) throw new HttpError(400, 'INVALID_ID', '식별자가 올바르지 않습니다');
  return parsed.data;
}

export async function requirePermission(
  ctx: TradeContext, resource: string, action: string, branchId: string | null,
): Promise<void> {
  const grants = await ctx.client.query<PermissionGrant>(`SELECT company_id,member_id,
    action,resource_type,scope_type,scope_id,valid_from,valid_to,cancelled_at
    FROM app.permission_grant WHERE company_id=$1 AND member_id=$2
    AND cancelled_at IS NULL AND valid_from<=clock_timestamp()
    AND (valid_to IS NULL OR valid_to>clock_timestamp())`, [ctx.companyId, ctx.memberId]);
  if (!can({ id: ctx.memberId, companyId: ctx.companyId }, action,
    { type: resource, companyId: ctx.companyId, branchId }, grants.rows)) {
    throw new HttpError(403, 'FORBIDDEN', '업무 권한이 없습니다');
  }
}

export async function lockTrade(
  ctx: TradeContext, table: TradeTable, rowVersion: number,
): Promise<TradeRow> {
  const result = await ctx.client.query<TradeRow>(`SELECT id,branch_id,status,
    row_version::text,${columns[table]} FROM app.${table}
    WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL
      AND ($3::uuid IS NULL OR branch_id=$3::uuid) FOR UPDATE`,
  [ctx.companyId, routeId(ctx), ctx.branchId ?? null]);
  const row = result.rows[0];
  if (!row) throw new HttpError(404, 'NOT_FOUND', '문서를 찾을 수 없습니다');
  if (row.row_version !== String(rowVersion)) {
    throw new HttpError(409, 'VERSION_CONFLICT', '문서가 변경되었습니다');
  }
  return row;
}

export async function requireAvailableFile(
  ctx: TradeContext, fileId: string, ownerType: string, ownerId: string,
): Promise<void> {
  const result = await ctx.client.query(`SELECT f.id FROM app.file_object f
    WHERE f.company_id=$1 AND f.id=$2 AND f.status='AVAILABLE'
      AND f.cancelled_at IS NULL
      AND ($5::uuid IS NULL OR f.branch_id=$5::uuid)
      AND EXISTS (SELECT 1 FROM app.file_upload_session s
        WHERE s.company_id=f.company_id AND s.file_object_id=f.id
          AND s.completed_at IS NOT NULL AND s.cancelled_at IS NULL
          AND s.owner_type=$3 AND s.owner_id=$4)
      AND EXISTS (SELECT 1 FROM app.file_link l
        WHERE l.company_id=f.company_id AND l.file_object_id=f.id
          AND l.owner_type=$3 AND l.owner_id=$4 AND l.cancelled_at IS NULL)
    FOR SHARE OF f`, [ctx.companyId, fileId, ownerType, ownerId, ctx.branchId ?? null]);
  if (result.rows.length !== 1) {
    throw new HttpError(409, 'FILE_NOT_AVAILABLE', '완료된 원본 파일을 확인할 수 없습니다');
  }
}
