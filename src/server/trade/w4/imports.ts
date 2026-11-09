import { z } from 'zod';
import { HttpError } from '@/server/http/errors';
import { todayKst } from '@/server/time/kstDate';
import { importSchema, customsSchema } from './schemas';
import { lockTrade, requirePermission, type TradeContext } from './types';

export async function createImport(ctx: TradeContext<z.infer<typeof importSchema>>) {
  const supplier = await ctx.client.query(`SELECT id FROM app.party
    WHERE company_id=$1 AND id=$2 AND cancelled_at IS NULL`,
  [ctx.companyId, ctx.input.supplier_id]);
  if (supplier.rows.length !== 1) throw new HttpError(404, 'SUPPLIER_NOT_FOUND', 'Supplier not found');
  await requirePermission(ctx, 'party', 'read', ctx.branchId ?? null);
  const number = await ctx.client.query(`SELECT app.next_document_no('IMS',NULL,$1::date) AS value`, [todayKst()]);
  const result = await ctx.client.query(`INSERT INTO app.import_shipment
    (company_id,branch_id,document_no,supplier_id,incoterm,vessel_or_flight,shipped_on,arrived_on,created_by,updated_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)
    RETURNING id,document_no,status,row_version::text`,
  [ctx.companyId, ctx.branchId ?? null, number.rows[0].value, ctx.input.supplier_id,
    ctx.input.incoterm ?? null, ctx.input.vessel_or_flight ?? null,
    ctx.input.shipped_on ?? null, ctx.input.arrived_on ?? null, ctx.memberId]);
  return result.rows[0];
}

export async function clearCustoms(ctx: TradeContext<z.infer<typeof customsSchema>>) {
  const shipment = await lockTrade(ctx, 'import_shipment', ctx.input.row_version);
  await requirePermission(ctx, 'import_shipment', 'update', shipment.branch_id);
  await requirePermission(ctx, 'customs_declaration', 'create', shipment.branch_id);
  if (shipment.status !== 'SHIPPED') throw new HttpError(409, 'INVALID_STATE', 'Shipment must be shipped');
  const result = await ctx.client.query(`INSERT INTO app.customs_declaration
    (company_id,branch_id,import_shipment_id,declaration_no,declared_on,hs_code,customs_amount_krw,created_by,updated_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8) RETURNING id`,
  [ctx.companyId, shipment.branch_id, shipment.id, ctx.input.declaration_no,
    ctx.input.declared_on, ctx.input.hs_code ?? null, ctx.input.customs_amount_krw, ctx.memberId]);
  const updated = await ctx.client.query(`UPDATE app.import_shipment
    SET status='CUSTOMS_CLEARED',updated_by=$1 WHERE company_id=$2 AND id=$3
    RETURNING id,status,row_version::text`, [ctx.memberId, ctx.companyId, shipment.id]);
  return { ...updated.rows[0], customs_declaration_id: result.rows[0].id };
}
