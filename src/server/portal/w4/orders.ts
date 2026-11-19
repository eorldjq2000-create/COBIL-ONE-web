import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import type { PortalOrderDto, PortalOrderLineDto, PortalSessionContext } from './types';
import { parsePaginationParams } from './queries';

export async function listPortalOrders(
  client: PoolClient,
  session: PortalSessionContext,
  params: Record<string, any>
): Promise<{ rows: PortalOrderDto[]; total: number }> {
  const { limit, offset } = parsePaginationParams(params);
  const rowsRes = await client.query(
    `SELECT id, document_no, order_date, delivery_due_date, currency_code, total_amount_krw, status
     FROM app.sales_order
     WHERE company_id = $1 AND party_id = $2 AND cancelled_at IS NULL
     ORDER BY order_date DESC
     LIMIT $3 OFFSET $4`,
    [session.companyId, session.partyId, limit, offset]
  );

  const countRes = await client.query(
    `SELECT COUNT(*)::int AS count
     FROM app.sales_order
     WHERE company_id = $1 AND party_id = $2 AND cancelled_at IS NULL`,
    [session.companyId, session.partyId]
  );

  return {
    rows: rowsRes.rows,
    total: countRes.rows[0]?.count || 0,
  };
}

export async function getPortalOrderById(
  client: PoolClient,
  session: PortalSessionContext,
  orderId: string
): Promise<PortalOrderDto> {
  const result = await client.query(
    `SELECT id, document_no, order_date, delivery_due_date, currency_code, total_amount_krw, status
     FROM app.sales_order
     WHERE company_id = $1 AND party_id = $2 AND id = $3`,
    [session.companyId, session.partyId, orderId]
  );

  if (result.rows.length === 0) {
    throw new HttpError(404, 'NOT_FOUND', '주문을 찾을 수 없습니다');
  }

  const order = result.rows[0];
  const linesRes = await client.query(
    `SELECT id, line_no, item_id, quantity, unit_price, supply_amount_krw, tax_amount_krw
     FROM app.sales_order_line
     WHERE sales_order_id = $1
     ORDER BY line_no ASC`,
    [order.id]
  );

  order.lines = linesRes.rows as PortalOrderLineDto[];
  return order;
}
