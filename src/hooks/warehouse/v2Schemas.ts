import { z } from 'zod';

export const uuid = z.string().uuid();
export const version = z.number().int().positive();
const text = (max: number) => z.string().trim().min(1).max(max);
export const safetyQuantity = z.string().regex(/^\d{1,14}(\.\d{1,6})?$/);
export const itemCreate = z.object({
  sku: text(64), name: text(200), base_uom_id: uuid,
  tracking_type: z.enum(['NONE', 'LOT', 'SERIAL']),
  safety_stock_qty: safetyQuantity.optional(),
}).strict();
export const itemUpdate = itemCreate.pick({ name: true, tracking_type: true, safety_stock_qty: true })
  .extend({ row_version: version }).strict();
export const partyCreate = z.object({
  party_code: text(50), legal_name: text(200), trade_name: text(200).nullable().optional(),
  tax_number: z.string().regex(/^\d{10}$/).nullable().optional(),
}).strict();
export const partyUpdate = partyCreate.omit({ party_code: true }).extend({ row_version: version }).strict();
export const locationCreate = z.object({
  warehouse_id: uuid, parent_id: uuid.nullish(), code: text(1000), name: text(1000),
  location_type: z.enum(['INTERNAL', 'TRANSIT', 'QC', 'SUBCONTRACT', 'CUSTOMER', 'SCRAP']),
}).strict();
export const locationUpdate = locationCreate.pick({ name: true, location_type: true })
  .extend({ row_version: version }).strict();
