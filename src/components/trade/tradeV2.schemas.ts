import { z } from 'zod';

export const uuid = z.string().uuid();
const text = z.string().trim().max(1000);
const requiredText = text.min(1);
const date = z.iso.date();
const optionalDate = z.union([date, z.literal('')]).transform(value => value || null);
const optionalText = text.transform(value => value || null);
const version = z.number().int().positive();
export const decimal = z.string().regex(/^\d{1,16}(\.\d{1,4})?$/);
export const krw = z.union([
  z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  z.string().regex(/^\d{1,18}$/),
]);
const row = z.object({ id: uuid, row_version: version });

// 목록은 자원 listColumns와 엔진 공통 열(id, row_version)만 읽는다.
export const partyRow = row.extend({
  legal_name: z.string(), trade_name: z.string().nullable(), party_code: z.string(),
});
export type TradeParty = z.infer<typeof partyRow>;
export const shipmentRow = row.extend({
  document_no: z.string(), supplier_id: uuid, incoterm: z.string().nullable(),
  vessel_or_flight: z.string().nullable(), shipped_on: date.nullable(), arrived_on: date.nullable(),
  status: z.enum(['PLANNED', 'SHIPPED', 'CUSTOMS_CLEARED', 'RECEIVED', 'SETTLED']),
});
export type ShipmentRecord = z.infer<typeof shipmentRow>;
export type ShipmentView = ShipmentRecord & { supplier_name: string };
export const shipmentInput = z.object({
  supplier_id: uuid, incoterm: optionalText, vessel_or_flight: optionalText,
  shipped_on: optionalDate, arrived_on: optionalDate,
}).strict();
export const shipmentPatch = shipmentInput.omit({ supplier_id: true }).extend({ row_version: version });

export const customsRow = row.extend({
  import_shipment_id: uuid, declaration_no: z.string(), declared_on: date,
  hs_code: z.string().nullable(), customs_amount_krw: krw,
});
export type CustomsRecord = z.infer<typeof customsRow>;
export const customsInput = z.object({
  import_shipment_id: uuid, declaration_no: requiredText, declared_on: date,
  hs_code: optionalText, customs_amount_krw: z.string().trim().regex(/^\d{1,18}$/),
}).strict();

export const landedCostRow = row.extend({
  import_shipment_id: uuid, cost_type: z.string(), amount_krw: krw,
  allocation_method: z.string(), created_at: z.union([z.string(), z.number()]).optional(),
});
export type LandedCostRecord = z.infer<typeof landedCostRow>;
export const landedCostInput = z.object({
  import_shipment_id: uuid, cost_type: requiredText,
  amount_krw: z.string().trim().regex(/^\d{1,18}$/),
  allocation_method: requiredText,
}).strict();

export const creditRow = row.extend({
  lc_no: z.string(), party_id: uuid, currency_code: z.string(), amount: decimal,
  expires_on: date.nullable(), status: z.string(),
});
export type CreditRecord = z.infer<typeof creditRow>;
export type CreditView = CreditRecord & { party_name: string };
export const creditInput = z.object({
  lc_no: requiredText, party_id: uuid,
  currency_code: z.string().trim().regex(/^[A-Za-z]{3}$/).transform(value => value.toUpperCase()),
  amount: decimal, expires_on: optionalDate,
}).strict();
export type CreditValues = { lc_no: string; party_id: string; currency_code: string; amount: string; expires_on: string };
export const creditPatch = creditInput.omit({ lc_no: true }).extend({ row_version: version });

export const documentRow = row.extend({
  document_no: z.string(), trade_type: z.enum(['IMPORT', 'EXPORT']), document_type: z.string(),
  file_object_id: uuid.nullable(), status: z.string(), created_at: z.string().refine(value => Number.isFinite(Date.parse(value))),
});
export type TradeDocumentRecord = z.infer<typeof documentRow>;

export function parseRows<T>(schema: z.ZodType<T>, data: unknown): T[] {
  return z.array(schema).parse(data);
}

export function partyName(parties: TradeParty[], id: string): string {
  const party = parties.find(candidate => candidate.id === id);
  return party?.trade_name?.trim() || party?.legal_name || '';
}
