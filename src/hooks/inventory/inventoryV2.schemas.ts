import { z } from 'zod';

const uuid = z.string().uuid();
const text = z.string().trim().min(1);
const quantity = z.union([z.string(), z.number().finite()])
  .transform(String).pipe(z.string().regex(/^-?\d+(?:\.\d+)?$/));

// 각 스키마는 자원의 listColumns와 자동 포함되는 id만 읽는다.
export const itemSchema = z.object({
  id: uuid, sku: text, name: text, tracking_type: z.enum(['NONE', 'LOT', 'SERIAL']),
  safety_stock_qty: quantity.nullish(),
});
export const partySchema = z.object({ id: uuid, legal_name: text, trade_name: text.nullish() });
export const warehouseSchema = z.object({ id: uuid, code: text, name: text });
export const locationSchema = z.object({ id: uuid, warehouse_id: uuid, code: text, name: text });
export const balanceSchema = z.object({
  id: uuid, item_id: uuid, warehouse_id: uuid.nullable(), location_id: uuid,
  lot_id: uuid.nullish(), serial_id: uuid.nullish(), on_hand: quantity, reserved: quantity, hold: quantity,
});
export const purchaseOrderSchema = z.object({
  id: uuid, document_no: text, supplier_id: uuid, order_date: z.iso.date(), status: text,
  warehouse_id: uuid.nullish(),
});
export const purchaseLineSchema = z.object({
  id: uuid, purchase_order_id: uuid, line_no: z.number().int().positive(), item_id: uuid, quantity,
});
export const receiptSchema = z.object({
  id: uuid, document_no: text, purchase_order_id: uuid, received_on: z.iso.date(), status: text,
});
export const receiptLineSchema = z.object({
  id: uuid, goods_receipt_id: uuid, purchase_order_line_id: uuid, item_id: uuid,
  received_quantity: quantity, accepted_quantity: quantity, rejected_quantity: quantity,
  location_id: uuid.nullish(),
});
export const countSchema = z.object({
  id: uuid, document_no: text, warehouse_id: uuid, count_date: z.iso.date(), status: text,
});
export const countLineSchema = z.object({
  id: uuid, inventory_count_id: uuid, item_id: uuid, location_id: uuid, lot_id: uuid.nullish(),
  system_quantity: quantity, counted_quantity: quantity.nullable(),
});
