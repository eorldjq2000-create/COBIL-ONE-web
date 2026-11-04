import { z } from 'zod';

export const ImportLineItemSchema = z.object({
  item_id: z.string().min(1, '품목 ID는 필수입니다'),
  item_name: z.string().min(1, '품목명은 필수입니다'),
  qty: z.number().int().positive('수량은 양의 정수여야 합니다'),
  unit_price_foreign: z.number().positive('외화 단가는 양수여야 합니다'),
  amount_foreign: z.number().nonnegative().optional(),
  weight_kg: z.number().nonnegative().optional(),
});

export const CreateImportShipmentSchema = z.object({
  po_ids: z.array(z.string()).default([]),
  supplier_id: z.string().min(1, '공급사 ID는 필수입니다'),
  supplier_name: z.string().min(1, '공급사명은 필수입니다'),
  currency: z.string().min(1).default('USD'),
  fx_rate_at_po: z.number().positive('발주 환율은 양수여야 합니다'),
  bl_no: z.string().optional(),
  carrier: z.string().optional(),
  departure_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식이어야 합니다').optional(),
  eta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식이어야 합니다').optional(),
  trade_doc_ids: z.array(z.string()).default([]),
  lines: z.array(ImportLineItemSchema).min(1, '최소 1개 이상의 품목이 필요합니다'),
  allocation_method: z.enum(['VALUE', 'QTY', 'WEIGHT']).default('VALUE'),
});

export const UpdateShipmentDetailsSchema = z.object({
  bl_no: z.string().optional(),
  carrier: z.string().optional(),
  departure_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  eta: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  arrived_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  trade_doc_ids: z.array(z.string()).optional(),
  status: z.enum(['ORDERED', 'SHIPPED', 'ARRIVED', 'CLEARED', 'RECEIVED', 'CLOSED']).optional(),
});

export const CustomsDeclarationSchema = z.object({
  declaration_no: z.string().min(5, '수입신고번호를 입력해주세요'),
  cleared_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '통관일자는 YYYY-MM-DD 형식이어야 합니다'),
  duty: z.number().nonnegative('관세는 0 이상이어야 합니다'),
  vat: z.number().nonnegative('부가세는 0 이상이어야 합니다'),
  fee: z.number().nonnegative('통관수수료는 0 이상이어야 합니다'),
  hs_code: z.string().optional(),
});

export const ImportCostItemSchema = z.object({
  id: z.string().optional(),
  type: z.enum(['FREIGHT', 'INSURANCE', 'OTHER']),
  amount_krw: z.number().nonnegative('비용은 0 이상이어야 합니다'),
  description: z.string().optional(),
});

export const ImportCostsSchema = z.object({
  costs: z.array(ImportCostItemSchema),
  allocation_method: z.enum(['VALUE', 'QTY', 'WEIGHT']).optional(),
});

export const ReceiveImportSchema = z.object({
  received_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  warehouse_id: z.string().optional(),
  memo: z.string().optional(),
});

export const SettleImportSchema = z.object({
  settlement_rate: z.number().positive('결제 환율은 양수여야 합니다'),
  settled_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '결제일자는 YYYY-MM-DD 형식이어야 합니다'),
  currency: z.string().optional(),
  bank_account_code: z.string().default('103'),
});
