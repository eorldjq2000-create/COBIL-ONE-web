import type { PoolClient } from 'pg';
import type { RouteContext } from '../../http/types';
import { HttpError } from '../../http/errors';
import { can, type PermissionGrant } from '../../authz/can';
import { Money } from './schema';

export interface Actor {
  id: string;
  org_unit_id: string | null;
  role_codes: string[];
  rank_no: number | null;
  grants: PermissionGrant[];
}
export interface Source {
  document_type: string;
  id: string;
  version: number;
  branch_id: string | null;
  owner_id: string | null;
  amount_krw: string;
  currency_code: 'KRW';
  lines: { id: string; row_version: number }[];
  attachments: { id: string; row_version: number; link_id: string; link_version: number }[];
}

export async function loadActor(client: PoolClient, companyId: string, memberId: string, branchId: string | null) {
  const member = await client.query<{ id: string; org_unit_id: string | null }>(
    `SELECT m.id, ms.org_unit_id FROM app.member m
     JOIN app.membership ms ON ms.company_id=m.company_id AND ms.member_id=m.id
     WHERE m.company_id=$1 AND m.id=$2 AND m.status='ACTIVE' AND m.cancelled_at IS NULL
       AND ms.status='ACTIVE' AND ms.cancelled_at IS NULL
       AND (m.branch_id IS NULL OR m.branch_id=$3)
       AND (ms.branch_id IS NULL OR ms.branch_id=$3)
       AND ms.valid_from <= (clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date
       AND (ms.valid_to IS NULL OR ms.valid_to >= (clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date)
     ORDER BY ms.branch_id NULLS LAST, ms.valid_from DESC, ms.id LIMIT 1`,
    [companyId, memberId, branchId],
  );
  if (!member.rows[0]) throw new HttpError(403, 'APPROVAL_MEMBERSHIP_REQUIRED', '활성 소속을 확인해 주세요');
  const grants = await client.query<PermissionGrant & { role_code: string | null; rank_no: number | null }>(
    `SELECT pg.id,pg.company_id,pg.member_id,pg.role_grade_id,pg.action,pg.resource_type,
       pg.scope_type,pg.scope_id,pg.valid_from,pg.valid_to,pg.cancelled_at,rg.code AS role_code,rg.rank_no
     FROM app.permission_grant pg
     LEFT JOIN app.role_grade rg ON rg.company_id=pg.company_id AND rg.id=pg.role_grade_id
       AND rg.cancelled_at IS NULL
     WHERE pg.company_id=$1 AND pg.member_id=$2 AND pg.cancelled_at IS NULL
       AND pg.valid_from<=clock_timestamp() AND (pg.valid_to IS NULL OR pg.valid_to>clock_timestamp())
     ORDER BY pg.id`,
    [companyId, memberId],
  );
  const roles = grants.rows.filter(grant => grant.role_code && can({ id: memberId, companyId, branchId }, 'approve',
    { type: 'approval_instance', companyId, branchId, orgUnitId: member.rows[0].org_unit_id }, [grant]));
  return { ...member.rows[0], grants: grants.rows,
    role_codes: [...new Set(roles.map(row => row.role_code!))],
    rank_no: roles.length ? Math.max(...roles.map(row => row.rank_no!)) : null } satisfies Actor;
}

export function requirePermission(actor: Actor, companyId: string, branchId: string | null,
  action: string, resourceType: string, ownerId?: string | null) {
  if (!can({ id: actor.id, companyId, branchId }, action,
    { type: resourceType, companyId, branchId, orgUnitId: actor.org_unit_id, ownerId }, actor.grants)) {
    throw new HttpError(403, 'FORBIDDEN', '이 문서에 대한 권한이 없습니다');
  }
}

export async function lockSource(ctx: RouteContext, documentType: string, documentId: string): Promise<Source> {
  if (documentType === 'STOCKTAKE' || documentType === 'inventory_count') {
    const result = await ctx.client.query<{
      id: string; row_version: number; branch_id: string | null; created_by: string | null; status: string;
    }>(
      `SELECT id,row_version,branch_id,created_by,status
       FROM app.inventory_count WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL FOR UPDATE`,
      [ctx.companyId, documentId],
    );
    let row = result.rows[0];
    if (!row && ctx.branchId) {
      const saved = await ctx.client.query<{ val: string }>("SELECT current_setting('app.company_wide', true) AS val");
      await ctx.client.query("SELECT set_config('app.company_wide', 'true', true)");
      try {
        const probe = await ctx.client.query<{ branch_id: string | null }>(
          `SELECT branch_id FROM app.inventory_count WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL`,
          [ctx.companyId, documentId],
        );
        if (probe.rows[0] && probe.rows[0].branch_id !== ctx.branchId) {
          throw new HttpError(403, 'SOURCE_BRANCH_MISMATCH', '원문 지점을 확인해 주세요');
        }
      } finally {
        await ctx.client.query("SELECT set_config('app.company_wide', $1, true)", [saved.rows[0]?.val || 'false']);
      }
    }
    if (!row) throw new HttpError(404, 'SOURCE_NOT_FOUND', '원문을 찾을 수 없습니다');
    if (ctx.branchId && row.branch_id !== ctx.branchId) throw new HttpError(403, 'SOURCE_BRANCH_MISMATCH', '원문 지점을 확인해 주세요');
    const actor = await loadActor(ctx.client, ctx.companyId, ctx.memberId, row.branch_id);
    requirePermission(actor, ctx.companyId, row.branch_id, 'read', 'inventory_count', row.created_by);
    if (row.status !== 'DRAFT' && row.status !== 'COUNTING') throw new HttpError(409, 'SOURCE_NOT_EDITABLE', '상신 가능한 원문 상태가 아닙니다');
    const lines = await ctx.client.query<{ id: string; row_version: number }>(
      `SELECT id,row_version FROM app.inventory_count_line
       WHERE company_id=$1 AND inventory_count_id=$2 AND cancelled_at IS NULL ORDER BY id FOR UPDATE`,
      [ctx.companyId, documentId],
    );
    if (!lines.rows.length) {
      throw new HttpError(409, 'SOURCE_AMOUNT_INVALID', '원문 행을 확인해 주세요');
    }
    return {
      document_type: documentType, id: row.id, version: Number(row.row_version),
      branch_id: row.branch_id, owner_id: row.created_by, amount_krw: '0',
      currency_code: 'KRW', lines: lines.rows.map(line => ({ id: line.id, row_version: Number(line.row_version) })),
      attachments: [],
    };
  }
  if (documentType !== 'PURCHASE_ORDER' && documentType !== 'PO') {
    throw new HttpError(503, 'APPROVAL_SOURCE_UNSUPPORTED', '원문 담당자의 결재 연계가 필요합니다');
  }
  const result = await ctx.client.query<{
    id: string; row_version: number; branch_id: string | null; created_by: string | null;
    total_amount_krw: string; supply_amount_krw: string; tax_amount_krw: string;
    currency_code: string; status: string;
  }>(
    `SELECT id,row_version,branch_id,created_by,total_amount_krw,supply_amount_krw,tax_amount_krw,currency_code,status
     FROM app.purchase_order WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL FOR UPDATE`,
    [ctx.companyId, documentId],
  );
  let row = result.rows[0];
  if (!row && ctx.branchId) {
    const saved = await ctx.client.query<{ val: string }>("SELECT current_setting('app.company_wide', true) AS val");
    await ctx.client.query("SELECT set_config('app.company_wide', 'true', true)");
    try {
      const probe = await ctx.client.query<{ branch_id: string | null }>(
        `SELECT branch_id FROM app.purchase_order WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL`,
        [ctx.companyId, documentId],
      );
      if (probe.rows[0] && probe.rows[0].branch_id !== ctx.branchId) {
        throw new HttpError(403, 'SOURCE_BRANCH_MISMATCH', '원문 지점을 확인해 주세요');
      }
    } finally {
      await ctx.client.query("SELECT set_config('app.company_wide', $1, true)", [saved.rows[0]?.val || 'false']);
    }
  }
  if (!row) throw new HttpError(404, 'SOURCE_NOT_FOUND', '원문을 찾을 수 없습니다');
  if (ctx.branchId && row.branch_id !== ctx.branchId) throw new HttpError(403, 'SOURCE_BRANCH_MISMATCH', '원문 지점을 확인해 주세요');
  const actor = await loadActor(ctx.client, ctx.companyId, ctx.memberId, row.branch_id);
  requirePermission(actor, ctx.companyId, row.branch_id, 'read', 'purchase_order', row.created_by);
  if (row.status !== 'DRAFT') throw new HttpError(409, 'SOURCE_NOT_EDITABLE', '상신 가능한 원문 상태가 아닙니다');
  if (row.currency_code !== 'KRW') throw new HttpError(409, 'SOURCE_CURRENCY_UNSUPPORTED', '통화 환산 연계가 필요합니다');
  const lines = await ctx.client.query<{ id: string; row_version: number; supply_amount_krw: string; tax_amount_krw: string }>(
    `SELECT id,row_version,supply_amount_krw,tax_amount_krw FROM app.purchase_order_line
     WHERE company_id=$1 AND purchase_order_id=$2 AND cancelled_at IS NULL ORDER BY id FOR UPDATE`,
    [ctx.companyId, documentId],
  );
  const supply = lines.rows.reduce((sum, line) => sum + BigInt(line.supply_amount_krw), BigInt(0));
  const tax = lines.rows.reduce((sum, line) => sum + BigInt(line.tax_amount_krw), BigInt(0));
  if (!lines.rows.length || supply !== BigInt(row.supply_amount_krw) || tax !== BigInt(row.tax_amount_krw) ||
    supply + tax !== BigInt(row.total_amount_krw) || !Money.safeParse(row.total_amount_krw).success) {
    throw new HttpError(409, 'SOURCE_AMOUNT_INVALID', '원문 행과 합계를 다시 계산해 주세요');
  }
  const attachments = await ctx.client.query<Source['attachments'][number] & { status: string }>(
    `SELECT fo.id,fo.row_version,fl.id AS link_id,fl.row_version AS link_version,fo.status
     FROM app.file_link fl JOIN app.file_object fo ON fo.company_id=fl.company_id AND fo.id=fl.file_object_id
     WHERE fl.company_id=$1 AND fl.owner_type='purchase_order' AND fl.owner_id=$2
       AND fl.cancelled_at IS NULL AND fo.cancelled_at IS NULL ORDER BY fo.id,fl.id FOR SHARE OF fl,fo`,
    [ctx.companyId, documentId],
  );
  if (attachments.rows.some(file => file.status !== 'AVAILABLE')) {
    throw new HttpError(409, 'SOURCE_ATTACHMENT_UNAVAILABLE', '첨부 업로드와 검사를 완료해 주세요');
  }
  return { document_type: documentType, id: row.id, version: Number(row.row_version),
    branch_id: row.branch_id, owner_id: row.created_by, amount_krw: row.total_amount_krw,
    currency_code: row.currency_code, lines: lines.rows.map(line => ({ id: line.id, row_version: Number(line.row_version) })),
    attachments: attachments.rows.map(file => ({ id: file.id, row_version: Number(file.row_version),
      link_id: file.link_id, link_version: Number(file.link_version) })) };
}
