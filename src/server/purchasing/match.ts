import type { PoolClient } from 'pg';
import { HttpError } from '../http/errors';
import type { MatchInput } from './types';

export async function matchPurchase(
  client: PoolClient,
  companyId: string,
  memberId: string,
  input: MatchInput
): Promise<{ id: string; status: string; matched_quantity: string; matched_amount_krw: string }> {
  // 1. Lock and fetch PO line
  const poLineRes = await client.query<{
    id: string;
    item_id: string;
    quantity: string;
    supply_amount_krw: string;
    tax_amount_krw: string;
  }>(
    `SELECT id, item_id, quantity, supply_amount_krw, tax_amount_krw
     FROM app.purchase_order_line
     WHERE company_id = $1 AND id = $2
     FOR UPDATE`,
    [companyId, input.purchase_order_line_id]
  );

  if (poLineRes.rows.length === 0) {
    throw new HttpError(404, 'PO_LINE_NOT_FOUND', '해당 발주 행을 찾을 수 없습니다');
  }

  const poLine = poLineRes.rows[0];

  // 2. Lock and fetch GR line if provided
  if (input.goods_receipt_line_id) {
    const grLineRes = await client.query<{
      id: string;
      item_id: string;
      received_quantity: string;
      accepted_quantity: string;
    }>(
      `SELECT id, item_id, received_quantity, accepted_quantity
       FROM app.goods_receipt_line
       WHERE company_id = $1 AND id = $2
       FOR UPDATE`,
      [companyId, input.goods_receipt_line_id]
    );

    if (grLineRes.rows.length === 0) {
      throw new HttpError(404, 'GR_LINE_NOT_FOUND', '해당 입고 행을 찾을 수 없습니다');
    }

    if (grLineRes.rows[0].item_id !== poLine.item_id) {
      throw new HttpError(400, 'ITEM_MISMATCH', '발주 품목과 입고 품목이 일치하지 않습니다');
    }
  }

  // 3. Check cumulative matched quantity
  const prevMatchRes = await client.query<{ sum_qty: string }>(
    `SELECT coalesce(sum(matched_quantity), 0)::numeric AS sum_qty
     FROM app.purchase_match
     WHERE company_id = $1 AND purchase_order_line_id = $2`,
    [companyId, input.purchase_order_line_id]
  );

  const prevQty = Number(prevMatchRes.rows[0]?.sum_qty || 0);
  const newQty = Number(input.matched_quantity);
  const maxQty = Number(poLine.quantity);

  if (prevQty + newQty > maxQty) {
    throw new HttpError(
      409,
      'EXCESSIVE_MATCH_QUANTITY',
      `대사 누적 수량(${prevQty + newQty})이 발주 수량(${maxQty})을 초과합니다`
    );
  }

  // 4. Record match
  const matchRes = await client.query<{
    id: string;
    status: string;
    matched_quantity: string;
    matched_amount_krw: string;
  }>(
    `INSERT INTO app.purchase_match
      (company_id, purchase_order_line_id, goods_receipt_line_id, invoice_line_id,
       matched_quantity, matched_amount_krw, status, created_by, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, 'MATCHED', $7, $7)
     RETURNING id, status, matched_quantity, matched_amount_krw`,
    [
      companyId,
      input.purchase_order_line_id,
      input.goods_receipt_line_id || null,
      input.invoice_line_id || null,
      input.matched_quantity,
      input.matched_amount_krw,
      memberId,
    ]
  );

  return matchRes.rows[0];
}
