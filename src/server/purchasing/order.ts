import type { PoolClient } from 'pg';
import type { RouteContext } from '../http/types';
import { HttpError } from '../http/errors';
import { submitApproval } from '../engines/approval/submit';
import type { OrderSubmitInput, OrderCancelInput } from './types';

export async function submitOrder(
  ctx: RouteContext<OrderSubmitInput>,
  orderId: string
): Promise<{ id: string; status: string; approval_instance_id: string }> {
  const { client, companyId, input } = ctx;
  const poRes = await client.query<{
    id: string;
    total_amount_krw: string;
    status: string;
    row_version: number;
  }>(
    `SELECT id, total_amount_krw, status, row_version
     FROM app.purchase_order
     WHERE company_id = $1 AND id = $2
     FOR UPDATE`,
    [companyId, orderId]
  );

  if (poRes.rows.length === 0) {
    throw new HttpError(404, 'ORDER_NOT_FOUND', '해당 발주 문서를 찾을 수 없습니다');
  }

  const order = poRes.rows[0];
  if (order.status !== 'DRAFT') {
    throw new HttpError(400, 'INVALID_STATUS', 'DRAFT 상태의 발주만 결재 상신할 수 있습니다');
  }

  if (Number(order.row_version) !== Number(input.row_version)) {
    throw new HttpError(409, 'VERSION_CONFLICT', '동시 수정 충돌이 발생했습니다');
  }

  const linesRes = await client.query<{ cnt: number }>(
    `SELECT count(*)::int AS cnt FROM app.purchase_order_line
     WHERE company_id = $1 AND purchase_order_id = $2`,
    [companyId, orderId]
  );

  if (Number(linesRes.rows[0]?.cnt || 0) === 0) {
    throw new HttpError(400, 'NO_LINES', '발주 행이 비어 있습니다');
  }

  const approval = await submitApproval({
    ...ctx,
    input: {
      document_type: 'PURCHASE_ORDER',
      document_id: orderId,
      amount_krw: String(order.total_amount_krw),
    },
  });

  return {
    id: orderId,
    status: order.status,
    approval_instance_id: approval.id,
  };
}

export async function cancelOrder(
  client: PoolClient,
  companyId: string,
  memberId: string,
  orderId: string,
  input: OrderCancelInput
): Promise<{ id: string; status: string }> {
  const poRes = await client.query<{
    id: string;
    status: string;
    row_version: number;
  }>(
    `SELECT id, status, row_version
     FROM app.purchase_order
     WHERE company_id = $1 AND id = $2
     FOR UPDATE`,
    [companyId, orderId]
  );

  if (poRes.rows.length === 0) {
    throw new HttpError(404, 'ORDER_NOT_FOUND', '해당 발주 문서를 찾을 수 없습니다');
  }

  const order = poRes.rows[0];
  if (order.status === 'CANCELLED') {
    throw new HttpError(400, 'ALREADY_CANCELLED', '이미 취소된 발주입니다');
  }

  if (Number(order.row_version) !== Number(input.row_version)) {
    throw new HttpError(409, 'VERSION_CONFLICT', '동시 수정 충돌이 발생했습니다');
  }

  // Check if goods receipt exists
  const grRes = await client.query<{ cnt: number }>(
    `SELECT count(*)::int AS cnt FROM app.goods_receipt
     WHERE company_id = $1 AND purchase_order_id = $2 AND status != 'CANCELLED'`,
    [companyId, orderId]
  );

  if (Number(grRes.rows[0]?.cnt || 0) > 0) {
    throw new HttpError(
      409,
      'CANNOT_CANCEL_RECEIVED_ORDER',
      '이미 입고 처리가 진행된 발주는 취소할 수 없습니다'
    );
  }

  const updatedRes = await client.query<{ id: string; status: string }>(
    `UPDATE app.purchase_order
     SET status = 'CANCELLED', row_version = row_version + 1, updated_at = clock_timestamp(), updated_by = $3
     WHERE company_id = $1 AND id = $2
     RETURNING id, status`,
    [companyId, orderId, memberId]
  );

  return updatedRes.rows[0];
}

export interface OrderCloseInput {
  row_version: number;
  reason?: string | null;
}

export async function closeOrder(
  client: PoolClient,
  companyId: string,
  memberId: string,
  orderId: string,
  input: OrderCloseInput
): Promise<{ id: string; status: string; row_version: number }> {
  const poRes = await client.query<{
    id: string;
    status: string;
    row_version: number;
  }>(
    `SELECT id, status, row_version
     FROM app.purchase_order
     WHERE company_id = $1 AND id = $2
     FOR UPDATE`,
    [companyId, orderId]
  );

  if (poRes.rows.length === 0) {
    throw new HttpError(404, 'ORDER_NOT_FOUND', '해당 발주 문서를 찾을 수 없습니다');
  }

  const order = poRes.rows[0];
  if (order.status === 'CANCELLED') {
    throw new HttpError(400, 'ALREADY_CANCELLED', '이미 취소된 발주입니다');
  }

  if (order.status === 'RECEIVED') {
    throw new HttpError(400, 'ALREADY_CLOSED', '이미 마감되었거나 완료된 발주입니다');
  }

  if (order.status === 'DRAFT') {
    throw new HttpError(400, 'INVALID_STATUS', 'DRAFT 상태의 발주는 잔량 마감할 수 없습니다');
  }

  if (Number(order.row_version) !== Number(input.row_version)) {
    throw new HttpError(409, 'VERSION_CONFLICT', '동시 수정 충돌이 발생했습니다');
  }

  const updatedRes = await client.query<{ id: string; status: string; row_version: number | string }>(
    `UPDATE app.purchase_order
     SET status = 'RECEIVED', row_version = row_version + 1, updated_at = clock_timestamp(), updated_by = $3
     WHERE company_id = $1 AND id = $2
     RETURNING id, status, row_version`,
    [companyId, orderId, memberId]
  );

  const row = updatedRes.rows[0];
  return {
    id: row.id,
    status: row.status,
    row_version: Number(row.row_version),
  };
}
