import type { TradeContext } from '@/server/trade/w4/types';
import { routeId, requirePermission } from '@/server/trade/w4/types';
import { HttpError } from '@/server/http/errors';

export interface EdiRow {
  id: string;
  edi_partner_id: string;
  branch_id: string | null;
  row_version: string;
  status: string;
  direction: string;
  partner_message_id: string;
  raw_file_id: string | null;
}

export async function lockPartner(ctx: TradeContext, partnerId: string) {
  const result = await ctx.client.query(`SELECT id,branch_id,status,schema_version,credential_set
    FROM app.edi_partner WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL
      AND archived_at IS NULL AND ($3::uuid IS NULL OR branch_id=$3::uuid) FOR UPDATE`,
  [ctx.companyId, partnerId, ctx.branchId ?? null]);
  if (result.rows.length !== 1) throw new HttpError(404, 'PARTNER_NOT_FOUND', 'Partner not found');
  if (result.rows[0].status !== 'ACTIVE') throw new HttpError(409, 'PARTNER_INACTIVE', 'Partner is inactive');
  return result.rows[0] as { id: string; branch_id: string | null; status: string;
    schema_version: string; credential_set: boolean };
}

export async function lockEdi(ctx: TradeContext, rowVersion: number, action: string): Promise<EdiRow> {
  const documentId = routeId(ctx);
  const hint = await ctx.client.query(`SELECT edi_partner_id FROM app.edi_document
    WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL
      AND ($3::uuid IS NULL OR branch_id=$3::uuid)`, [ctx.companyId, documentId, ctx.branchId ?? null]);
  if (hint.rows.length !== 1) throw new HttpError(404, 'NOT_FOUND', 'Document not found');
  const partner = await lockPartner(ctx, hint.rows[0].edi_partner_id);
  const result = await ctx.client.query<EdiRow>(`SELECT id,edi_partner_id,branch_id,row_version::text,
    status,direction,partner_message_id,raw_file_id FROM app.edi_document
    WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL FOR UPDATE`, [ctx.companyId, documentId]);
  const row = result.rows[0];
  if (!row || row.edi_partner_id !== partner.id || row.branch_id !== partner.branch_id) {
    throw new HttpError(409, 'DOCUMENT_SCOPE_MISMATCH', 'Document scope changed');
  }
  if (row.row_version !== String(rowVersion)) throw new HttpError(409, 'VERSION_CONFLICT', 'Document version changed');
  await requirePermission(ctx, 'edi_document', action, row.branch_id);
  return row;
}
