import { z } from 'zod';

export const MAX_BIGINT = BigInt('9223372036854775807');

export const QuantitySchema = z.union([z.number(), z.string()]).refine(
  (val) => {
    const n = typeof val === 'number' ? val : Number(val);
    return Number.isSafeInteger(n) && n > 0 && (typeof val === 'number' ? true : /^\d+$/.test(String(val).trim()));
  },
  { message: '수량은 안전정수 범위 내의 양의 정수여야 합니다' }
);

export const UnitPriceSchema = z.union([z.number(), z.string()]).refine(
  (val) => {
    const n = typeof val === 'number' ? val : Number(val);
    return Number.isSafeInteger(n) && n >= 0 && (typeof val === 'number' ? true : /^\d+$/.test(String(val).trim()));
  },
  { message: '단가는 안전정수 범위 내의 0 이상 정수여야 합니다' }
);

export const SalesOrderLineSchema = z.object({
  item_id: z.string().uuid(),
  quantity: QuantitySchema,
  unit_price: UnitPriceSchema,
  delivery_due_date: z.string().optional(),
}).strict();

export const CreateSalesOrderSchema = z.object({
  party_id: z.string().uuid(),
  contract_id: z.string().uuid().optional(),
  order_date: z.string().optional(),
  delivery_due_date: z.string().optional(),
  shipping_address: z.record(z.string(), z.unknown()).optional(),
  recipient_name: z.string().max(100).optional(),
  currency_code: z.enum(['KRW', 'USD', 'EUR', 'JPY', 'CNY']).optional(),
  lines: z.array(SalesOrderLineSchema).min(1).max(500),
}).strict();

export const ConfirmSalesOrderSchema = z.object({
  memo: z.string().max(500).optional(),
}).strict();

export const ConvertQuotationSchema = z.object({
  delivery_due_date: z.string().optional(),
  shipping_address: z.record(z.string(), z.unknown()).optional(),
  recipient_name: z.string().max(100).optional(),
}).strict();

export const ContractActSchema = z.object({
  action: z.enum(['ACTIVATE', 'SUSPEND', 'TERMINATE']),
  reason: z.string().max(500).optional(),
  file_id: z.string().uuid().optional(),
}).strict();

export const SalesReturnLineSchema = z.object({
  sales_order_line_id: z.string().uuid(),
  quantity: QuantitySchema,
  reason: z.string().min(1).max(500),
}).strict();

export const CreateSalesReturnSchema = z.object({
  sales_order_id: z.string().uuid(),
  requested_on: z.string().optional(),
  lines: z.array(SalesReturnLineSchema).min(1).max(500),
}).strict();

export const SalesReturnActSchema = z.object({
  action: z.enum(['APPROVE', 'RECEIVE', 'REFUND', 'CLOSE', 'CANCEL']),
  reason: z.string().max(500).optional(),
}).strict();

export const CrmActSchema = z.discriminatedUnion('entity', [
  z.object({
    entity: z.literal('lead'),
    action: z.enum(['QUALIFY', 'CONVERT']),
    party_id: z.string().uuid().optional(),
    legal_name: z.string().min(1).max(200).optional(),
    trade_name: z.string().max(200).optional(),
  }).strict(),
  z.object({
    entity: z.literal('opportunity'),
    action: z.literal('TRANSITION'),
    to_stage: z.string().min(1).max(50),
    probability: z.number().min(0).max(100).optional(),
    status: z.enum(['OPEN', 'WON', 'LOST', 'CANCELLED']).optional(),
  }).strict(),
]);

export const SalesSummaryQuerySchema = z.object({
  date_from: z.string().optional(),
  date_to: z.string().optional(),
  branch_id: z.string().uuid().optional(),
}).strict();
