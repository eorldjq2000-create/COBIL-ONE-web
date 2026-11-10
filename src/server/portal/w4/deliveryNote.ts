import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import type { PortalSessionContext } from './types';
import type { PortalDeliveryNoteItemView, PortalDeliveryNoteView } from '@/lib/portal/portalDocViews';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getPortalDeliveryNote(
  client: PoolClient,
  session: PortalSessionContext,
  shipmentId: string
): Promise<PortalDeliveryNoteView> {
  if (!shipmentId || !UUID_REGEX.test(shipmentId)) {
    throw new HttpError(404, 'NOT_FOUND', '출하 내역을 찾을 수 없습니다');
  }

  const shipmentRes = await client.query(
    `SELECT s.id,
            s.document_no,
            s.shipped_at,
            c.legal_name AS company_legal_name,
            c.business_number AS company_business_number,
            p.id AS party_id,
            p.legal_name AS party_legal_name
     FROM app.shipment s
     JOIN app.sales_order so ON so.id = s.sales_order_id AND so.company_id = s.company_id
     JOIN app.party p ON p.id = so.party_id AND p.company_id = s.company_id
     JOIN app.company c ON c.id = s.company_id
     WHERE s.company_id = $1 AND so.party_id = $2 AND s.id = $3`,
    [session.companyId, session.partyId, shipmentId]
  );

  if (shipmentRes.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '출하 내역을 찾을 수 없습니다');
  }

  const shipment = shipmentRes.rows[0];

  const linesRes = await client.query(
    `SELECT sl.id,
            sl.quantity,
            sl.sales_order_line_id,
            i.name AS item_name,
            sol.unit_price
     FROM app.shipment_line sl
     JOIN app.item i ON i.id = sl.item_id AND i.company_id = sl.company_id
     LEFT JOIN app.sales_order_line sol ON sol.id = sl.sales_order_line_id AND sol.company_id = sl.company_id
     WHERE sl.shipment_id = $1 AND sl.company_id = $2
     ORDER BY sl.created_at ASC`,
    [shipment.id, session.companyId]
  );

  const items: PortalDeliveryNoteItemView[] = linesRes.rows.map((row) => {
    const qty = Number(row.quantity);
    const unitPrice =
      row.sales_order_line_id != null && row.unit_price != null
        ? Number(row.unit_price)
        : 0;
    const amount = Math.round(qty * unitPrice);
    return {
      item_name: row.item_name,
      qty,
      unit_price: unitPrice,
      amount,
    };
  });

  const total_amount = items.reduce((sum, item) => sum + item.amount, 0);

  const shippedAtStr = shipment.shipped_at
    ? (shipment.shipped_at instanceof Date
        ? shipment.shipped_at.toISOString()
        : new Date(shipment.shipped_at).toISOString())
    : '';

  return {
    id: shipment.id,
    shipment_no: shipment.document_no,
    shipped_at: shippedAtStr,
    seller: {
      company_name: shipment.company_legal_name,
      biz_no: shipment.company_business_number ?? undefined,
    },
    client: {
      client_id: shipment.party_id,
      client_name: shipment.party_legal_name,
    },
    items,
    total_amount,
  };
}
