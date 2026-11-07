import type { PoolClient } from 'pg';
import { quantity, quantityText } from './calcNumeric';
import { MrpCalculationError, type MrpInput } from './types';

export async function loadSupplies(client: PoolClient, company: string, branch: string | null,
  itemIds: string[]) {
  const params = [company, branch, itemIds];
  const orders = (await client.query(
    `SELECT id,expected_receipt_date::text,status FROM app.purchase_order
     WHERE company_id=$1 AND branch_id IS NOT DISTINCT FROM $2::uuid
       AND cancelled_at IS NULL AND status IN ('ISSUED','PARTIALLY_RECEIVED')
       AND id IN (SELECT purchase_order_id FROM app.purchase_order_line
         WHERE company_id=$1 AND item_id=ANY($3::uuid[]))
     ORDER BY id FOR UPDATE`, params)).rows;
  const lines = (await client.query(
    `SELECT l.id,l.purchase_order_id,l.item_id,l.quantity::text FROM app.purchase_order_line l
     JOIN app.purchase_order p ON p.company_id=l.company_id AND p.id=l.purchase_order_id
     WHERE l.company_id=$1 AND l.branch_id IS NOT DISTINCT FROM $2::uuid
       AND p.branch_id IS NOT DISTINCT FROM $2::uuid AND l.cancelled_at IS NULL
       AND p.cancelled_at IS NULL AND p.status IN ('ISSUED','PARTIALLY_RECEIVED')
       AND l.item_id=ANY($3::uuid[])
     ORDER BY l.id FOR UPDATE OF l`, params)).rows;
  const receipts = (await client.query(
    `SELECT l.id,l.purchase_order_line_id,l.item_id,l.accepted_quantity::text,
       l.received_quantity::text,l.rejected_quantity::text,r.status
     FROM app.goods_receipt_line l
     JOIN app.goods_receipt r ON r.company_id=l.company_id AND r.id=l.goods_receipt_id
     WHERE l.company_id=$1 AND l.branch_id IS NOT DISTINCT FROM $2::uuid
       AND r.branch_id IS NOT DISTINCT FROM $2::uuid AND l.cancelled_at IS NULL
       AND r.cancelled_at IS NULL AND r.status IN ('ACCEPTED','PENDING_QC')
       AND l.purchase_order_line_id IN (SELECT id FROM app.purchase_order_line
         WHERE company_id=$1 AND item_id=ANY($3::uuid[]))
     ORDER BY l.id FOR UPDATE OF l,r`, params)).rows;
  const production = (await client.query(
    `SELECT id,item_id,planned_quantity::text,due_date::text,status FROM app.production_order
     WHERE company_id=$1 AND branch_id IS NOT DISTINCT FROM $2::uuid
       AND cancelled_at IS NULL AND status IN ('RELEASED','IN_PROGRESS')
       AND item_id=ANY($3::uuid[])
     ORDER BY id FOR UPDATE`, params)).rows;
  const outputs = (await client.query(
    `SELECT o.id,o.production_order_id,o.item_id,o.quantity::text FROM app.production_output o
     JOIN app.stock_movement m ON m.company_id=o.company_id AND m.id=o.stock_movement_id
     WHERE o.company_id=$1 AND o.branch_id IS NOT DISTINCT FROM $2::uuid
       AND m.branch_id IS NOT DISTINCT FROM $2::uuid AND o.cancelled_at IS NULL
       AND m.cancelled_at IS NULL AND m.status='POSTED' AND o.output_type='PRODUCT'
       AND o.production_order_id IN (SELECT id FROM app.production_order
         WHERE company_id=$1 AND item_id=ANY($3::uuid[]))
     ORDER BY o.id FOR UPDATE OF o,m`, params)).rows;
  const supplies: MrpInput['supplies'] = [];
  for (const line of lines) {
    const order = orders.find((p) => p.id === line.purchase_order_id)!;
    let received = BigInt(0);
    for (const receipt of receipts.filter((r) => r.purchase_order_line_id === line.id)) {
      if (receipt.item_id !== line.item_id) throw new MrpCalculationError('INVALID_SUPPLY');
      received += receipt.status === 'ACCEPTED' ? quantity(receipt.accepted_quantity) :
        quantity(receipt.received_quantity) - quantity(receipt.rejected_quantity);
    }
    const remaining = quantity(line.quantity) - received;
    if (remaining < BigInt(0)) throw new MrpCalculationError('INVALID_SUPPLY');
    if (remaining > BigInt(0)) {
      if (!order.expected_receipt_date) throw new MrpCalculationError('SUPPLY_DATE_REQUIRED');
      supplies.push({ itemId: line.item_id, quantity: quantityText(remaining),
        date: order.expected_receipt_date });
    }
  }
  for (const order of production) {
    let received = BigInt(0);
    for (const output of outputs.filter((o) => o.production_order_id === order.id)) {
      if (output.item_id !== order.item_id) throw new MrpCalculationError('INVALID_SUPPLY');
      received += quantity(output.quantity);
    }
    const remaining = quantity(order.planned_quantity) - received;
    if (remaining < BigInt(0)) throw new MrpCalculationError('INVALID_SUPPLY');
    if (remaining > BigInt(0)) {
      if (!order.due_date) throw new MrpCalculationError('SUPPLY_DATE_REQUIRED');
      supplies.push({ itemId: order.item_id, quantity: quantityText(remaining), date: order.due_date });
    }
  }
  return { supplies, source: { orders, lines, receipts, production, outputs } };
}
