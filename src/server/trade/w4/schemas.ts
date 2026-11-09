import { z } from 'zod';

export const id = z.string().uuid();
export const version = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const day = z.iso.date();
export const text = z.string().trim().min(1).max(200);
export const currency = z.string().regex(/^[A-Z]{3}$/);
export const krw = z.string().regex(/^(0|[1-9]\d{0,17})$/);
export const decimal = z.string().regex(/^(0|[1-9]\d{0,13})(\.\d{1,6})?$/)
  .refine(value => /[1-9]/.test(value));
export const fxRate = z.string().regex(/^(0|[1-9]\d{0,9})(\.\d{1,10})?$/)
  .refine(value => /[1-9]/.test(value));
export const importSchema = z.object({
  supplier_id: id,
  incoterm: text.optional(),
  vessel_or_flight: text.optional(),
  shipped_on: day.optional(),
  arrived_on: day.optional(),
}).strict().refine(value => !value.arrived_on ||
  (!!value.shipped_on && value.arrived_on >= value.shipped_on));
export const customsSchema = z.object({
  row_version: version,
  declaration_no: text,
  declared_on: day,
  hs_code: z.string().regex(/^\d{6,10}$/).optional(),
  customs_amount_krw: krw,
}).strict();
export const allocationLineSchema = z.object({
  goods_receipt_line_id: id,
  weight: decimal,
  allocated_amount_krw: krw,
}).strict();
export const allocateSchema = z.object({
  row_version: version,
  landed_cost_id: id,
  lines: z.array(allocationLineSchema).min(1).max(1000),
}).strict().refine(value => new Set(value.lines.map(line => line.goods_receipt_line_id)).size === value.lines.length);
export const settleSchema = z.object({
  row_version: version,
  currency_code: currency,
  amount: decimal,
  exchange_rate: fxRate,
  exchange_rate_source: text,
  exchange_rate_date: day,
  settled_on: day,
}).strict();
export const extractSchema = z.object({
  row_version: version,
  consent: z.boolean(),
  provider_notice_version: text,
}).strict();
export const reviewedFieldsSchema = z.object({
  currency_code: currency,
  amount: decimal,
  quantity: decimal,
}).strict();
export const reviewSchema = z.object({
  row_version: version,
  fields: reviewedFieldsSchema,
  letter_of_credit_id: id.optional(),
}).strict();
export const lcCheckSchema = z.object({
  row_version: version,
  party_id: id,
  currency_code: currency,
  amount: decimal,
  shipment_on: day,
}).strict();
