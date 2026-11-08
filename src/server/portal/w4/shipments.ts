import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import type { PortalSessionContext, PortalShipmentDto, PortalShipmentLineDto } from './types';
import { parsePaginationParams } from './queries';

export async function listPortalShipments(
  client: PoolClient,
  session: PortalSessionContext,
  params: Record<string, any>
): Promise<{ rows: PortalShipmentDto[]; total: number }> {
  const { limit, offset } = parsePaginationParams(params);
  const rowsRes = await client.query(
    `SELECT s.id, s.document_no, s.carrier_id, s.sales_order_id,
            s.tracking_no, s.shipped_at, s.delivered_at, s.status
     FROM app.shipment s
     JOIN app.sales_order so ON so.id = s.sales_order_id AND so.company_id = s.company_id
     WHERE s.company_id = $1 AND so.party_id = $2
     ORDER BY s.created_at DESC
     LIMIT $3 OFFSET $4`,
    [session.companyId, session.partyId, limit, offset]
  );

  const countRes = await client.query(
    `SELECT COUNT(*)::int AS count
     FROM app.shipment s
     JOIN app.sales_order so ON so.id = s.sales_order_id AND so.company_id = s.company_id
     WHERE s.company_id = $1 AND so.party_id = $2`,
    [session.companyId, session.partyId]
  );

  return {
    rows: rowsRes.rows,
    total: countRes.rows[0]?.count || 0,
  };
}

export async function getPortalShipmentById(
  client: PoolClient,
  session: PortalSessionContext,
  shipmentId: string
): Promise<PortalShipmentDto> {
  const result = await client.query(
    `SELECT s.id, s.document_no, s.carrier_id, s.sales_order_id,
            s.tracking_no, s.shipped_at, s.delivered_at, s.status
     FROM app.shipment s
     JOIN app.sales_order so ON so.id = s.sales_order_id AND so.company_id = s.company_id
     WHERE s.company_id = $1 AND so.party_id = $2 AND s.id = $3`,
    [session.companyId, session.partyId, shipmentId]
  );

  if (result.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '출하 내역을 찾을 수 없습니다');
  }

  const shipment = result.rows[0];
  const linesRes = await client.query(
    `SELECT id, shipment_id, item_id, quantity
     FROM app.shipment_line
     WHERE shipment_id = $1`,
    [shipment.id]
  );

  shipment.lines = linesRes.rows as PortalShipmentLineDto[];
  return shipment;
}
