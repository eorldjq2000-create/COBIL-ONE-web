import type { PoolClient } from 'pg';
import crypto from 'node:crypto';
import { HttpError } from '../http/errors';
import { nextDocumentNo } from '../db/documentNo';
import { todayKst } from '../time/kstDate';
import { runSalesReturnSideEffects } from '../finance/autoFlowJournals';
import type { CreateSalesReturnInput, SalesReturnActInput } from './types';

export async function createSalesReturnTx(
  client: PoolClient,
  companyId: string,
  branchId: string | null,
  input: CreateSalesReturnInput
) {
  const orderRes = await client.query(
    `SELECT id, status FROM app.sales_order
     WHERE id = $1 AND company_id = $2
     FOR UPDATE`,
    [input.sales_order_id, companyId]
  );

  if (orderRes.rowCount === 0) {
    throw new HttpError(404, 'SALES_ORDER_NOT_FOUND', '수주를 찾을 수 없습니다');
  }

  const order = orderRes.rows[0];
  if (!['APPROVED', 'PARTIALLY_FULFILLED', 'FULFILLED'].includes(order.status)) {
    throw new HttpError(400, 'INVALID_ORDER_STATUS', '확정 또는 출하된 수주에 대해서만 반품을 요청할 수 있습니다');
  }

  const returnId = crypto.randomUUID();
  const requestedOn = input.requested_on || todayKst();
  const documentNo = await nextDocumentNo(client, 'RCV', null, requestedOn);

  await client.query(
    `INSERT INTO app.sales_return (
      id, company_id, branch_id, document_no, sales_order_id, requested_on, status
    ) VALUES ($1, $2, $3, $4, $5, $6, 'REQUESTED')`,
    [returnId, companyId, branchId, documentNo, input.sales_order_id, requestedOn]
  );

  const createdLines = [];
  for (const line of input.lines) {
    const lineRes = await client.query(
      `SELECT id, quantity, sales_order_id
       FROM app.sales_order_line
       WHERE id = $1 AND company_id = $2
       FOR UPDATE`,
      [line.sales_order_line_id, companyId]
    );

    if (lineRes.rowCount === 0 || lineRes.rows[0].sales_order_id !== input.sales_order_id) {
      throw new HttpError(400, 'INVALID_ORDER_LINE', '해당 수주의 품목 행이 아닙니다');
    }

    // 기출하량: 취소되지 않은 SHIPPED·DELIVERED 출하의 라인 수량 합(src/server/logistics/w4/shipment.ts:176 과 같은 기준)
    const fulfillRes = await client.query(
      `SELECT COALESCE(SUM(sl.quantity), 0)::numeric AS fulfilled
       FROM app.shipment_line sl
       JOIN app.shipment s ON s.company_id = sl.company_id AND s.id = sl.shipment_id
       WHERE sl.sales_order_line_id = $1 AND sl.company_id = $2
         AND sl.cancelled_at IS NULL AND s.cancelled_at IS NULL
         AND s.status IN ('SHIPPED', 'DELIVERED')`,
      [line.sales_order_line_id, companyId]
    );
    const fulfilledQty = Number(fulfillRes.rows[0]?.fulfilled || 0);

    // 기반품량 확인 (취소되지 않은 반품)
    const returnedRes = await client.query(
      `SELECT COALESCE(SUM(srl.quantity), 0)::numeric AS returned
       FROM app.sales_return_line srl
       JOIN app.sales_return sr ON sr.id = srl.sales_return_id
       WHERE srl.sales_order_line_id = $1 AND sr.company_id = $2 AND sr.status != 'CANCELLED'`,
      [line.sales_order_line_id, companyId]
    );
    const previouslyReturned = Number(returnedRes.rows[0]?.returned || 0);

    const maxAllowed = fulfilledQty;
    const reqQty = Number(line.quantity);

    if (previouslyReturned + reqQty > maxAllowed) {
      throw new HttpError(400, 'EXCESSIVE_RETURN_QUANTITY', '반품 수량이 출하된 수량에서 이미 반품한 수량을 뺀 값을 넘습니다');
    }

    const lineId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.sales_return_line (
        id, company_id, branch_id, sales_return_id, sales_order_line_id, quantity, reason
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [lineId, companyId, branchId, returnId, line.sales_order_line_id, reqQty.toString(), line.reason]
    );

    createdLines.push({ id: lineId, sales_order_line_id: line.sales_order_line_id, quantity: reqQty, reason: line.reason });
  }

  return {
    sales_return: {
      id: returnId,
      document_no: documentNo,
      sales_order_id: input.sales_order_id,
      requested_on: requestedOn,
      status: 'REQUESTED',
      lines: createdLines,
    },
  };
}

export async function executeReturnAction(
  client: PoolClient,
  companyId: string,
  returnId: string,
  input: SalesReturnActInput
) {
  const returnRes = await client.query(
    `SELECT * FROM app.sales_return
     WHERE id = $1 AND company_id = $2
     FOR UPDATE`,
    [returnId, companyId]
  );

  if (returnRes.rowCount === 0) {
    throw new HttpError(404, 'RETURN_NOT_FOUND', '반품 요청을 찾을 수 없습니다');
  }

  const ret = returnRes.rows[0];
  let nextStatus: string;

  switch (input.action) {
    case 'APPROVE':
      if (ret.status !== 'REQUESTED') {
        throw new HttpError(400, 'INVALID_TRANSITION', 'REQUESTED 상태만 승인할 수 있습니다');
      }
      nextStatus = 'APPROVED';
      break;
    case 'RECEIVE':
      if (ret.status !== 'APPROVED') {
        throw new HttpError(400, 'INVALID_TRANSITION', 'APPROVED 상태만 입고 처리할 수 있습니다');
      }
      nextStatus = 'RECEIVED';
      break;
    case 'REFUND':
      if (ret.status !== 'RECEIVED') {
        throw new HttpError(400, 'INVALID_TRANSITION', 'RECEIVED 상태만 환불 정산할 수 있습니다');
      }
      nextStatus = 'REFUNDED';
      break;
    case 'CLOSE':
      if (!['RECEIVED', 'REFUNDED'].includes(ret.status)) {
        throw new HttpError(400, 'INVALID_TRANSITION', '환불/입고 완료된 반품만 종결할 수 있습니다');
      }
      nextStatus = 'CLOSED';
      break;
    case 'CANCEL':
      if (!['REQUESTED', 'APPROVED'].includes(ret.status)) {
        throw new HttpError(400, 'INVALID_TRANSITION', '이미 처리 진행 중인 반품은 취소할 수 없습니다');
      }
      nextStatus = 'CANCELLED';
      break;
    default:
      throw new HttpError(400, 'INVALID_ACTION', '지원하지 않는 반품 작업입니다');
  }

  const updateRes = await client.query(
    `UPDATE app.sales_return
     SET status = $1, updated_at = clock_timestamp(), row_version = row_version + 1
     WHERE id = $2 AND company_id = $3
     RETURNING id, document_no, sales_order_id, status, row_version`,
    [nextStatus, returnId, companyId]
  );
  const updated = updateRes.rows[0];
  const journalEntry = await runSalesReturnSideEffects({
    client, companyId, branchId: ret.branch_id ?? null, returnId, returnDocNo: updated.document_no, action: input.action,
  });
  return {
    sales_return: updated, action: input.action, reason: input.reason || null,
    ...(journalEntry ? { journal_entry: journalEntry } : {}),
  };
}
