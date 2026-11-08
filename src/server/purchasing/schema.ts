import { z } from 'zod';

export const uuidSchema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    '올바른 UUID 형식이 아닙니다'
  );

export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, '올바른 날짜(YYYY-MM-DD) 형식이 아닙니다');

export const qtySchema = z
  .union([
    z.number().positive(),
    z.string().regex(/^\d+(\.\d{1,6})?$/, '양수 수량이어야 합니다'),
  ])
  .transform((v) => String(v))
  .refine((v) => Number(v) > 0, '수량은 0보다 커야 합니다');

export const priceSchema = z
  .union([
    z.number().nonnegative(),
    z.string().regex(/^\d+(\.\d{1,4})?$/, '0 이상의 단가여야 합니다'),
  ])
  .transform((v) => String(v));

export const krwSchema = z
  .union([
    z.number().int().nonnegative(),
    z.string().regex(/^\d+$/, '0 이상의 정수 금액이어야 합니다'),
  ])
  .transform((v) => String(v));

export const RequisitionFromShortageSchema = z
  .object({
    recommendation_ids: z.array(uuidSchema).min(1, '최소 1개 이상의 추천 ID가 필요합니다'),
    request_date: dateSchema.optional(),
    title: z.string().max(200).optional().nullable(),
    reason: z.string().max(1000).optional().nullable(),
    department_id: z.string().max(100).optional().nullable(),
  })
  .strict();

export const RequisitionSubmitSchema = z
  .object({
    row_version: z.number().int().nonnegative(),
  })
  .strict();

export const CreateRfqSchema = z
  .object({
    requisition_id: uuidSchema.optional().nullable(),
    closes_at: z.string().datetime({ offset: true }).optional().nullable(),
    title: z.string().max(200).optional().nullable(),
  })
  .strict();

export const QuoteLineSchema = z
  .object({
    item_id: uuidSchema,
    quantity: qtySchema,
    unit_price: priceSchema,
    supply_amount_krw: krwSchema.optional(),
  })
  .strict();

export const CreateQuoteSchema = z
  .object({
    supplier_id: uuidSchema,
    currency_code: z.string().length(3).default('KRW'),
    quoted_at: z.string().datetime({ offset: true }).optional(),
    lines: z.array(QuoteLineSchema).optional(),
  })
  .strict();

export const AwardRfqSchema = z
  .object({
    quote_id: uuidSchema,
    row_version: z.number().int().nonnegative(),
    warehouse_id: uuidSchema.optional().nullable(),
    order_date: dateSchema.optional(),
  })
  .strict();

export const OrderSubmitSchema = z
  .object({
    row_version: z.number().int().nonnegative(),
  })
  .strict();

export const OrderCancelSchema = z
  .object({
    row_version: z.number().int().nonnegative(),
    reason: z.string().max(1000).optional().nullable(),
  })
  .strict();

export const MatchSchema = z
  .object({
    purchase_order_line_id: uuidSchema,
    goods_receipt_line_id: uuidSchema.optional().nullable(),
    invoice_line_id: uuidSchema.optional().nullable(),
    matched_quantity: qtySchema,
    matched_amount_krw: krwSchema,
  })
  .strict();
