import { z } from 'zod';

export const SampleItemSchema = z.object({
  item_id: z.string().min(1, '품목 ID는 필수입니다.'),
  item_name: z.string().min(1, '품목명은 필수입니다.'),
  qty: z.coerce.number().int().positive('수량은 1 이상이어야 합니다.'),
  warehouse_id: z.string().optional(),
  unit_cost: z.coerce.number().nonnegative().optional(),
  notes: z.string().optional(),
});

export const CreateSampleSchema = z.object({
  opportunity_id: z.string().optional(),
  opportunity_name: z.string().optional(),
  client_id: z.string().min(1, '고객사 ID는 필수입니다.'),
  client_name: z.string().min(1, '고객사명은 필수입니다.'),
  branch_id: z.string().optional(),
  branch_uid: z.string().optional(),
  warehouse_id: z.string().optional(),
  request_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '날짜 형식은 YYYY-MM-DD 이어야 합니다.').optional(),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '날짜 형식은 YYYY-MM-DD 이어야 합니다.').optional(),
  notes: z.string().optional(),
  items: z.array(SampleItemSchema).min(1, '최소 1개 이상의 품목을 등록해야 합니다.'),
});

export const TransitionSampleSchema = z.object({
  to_status: z.enum(['SHIPPED', 'RETURNED', 'CLOSED']),
  result: z.enum(['ACCEPTED', 'REJECTED']).optional().nullable(),
  reason: z.string().optional(),
  note: z.string().optional(),
  shipment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  return_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  warehouse_id: z.string().optional(),
});

export type CreateSampleInput = z.infer<typeof CreateSampleSchema>;
export type TransitionSampleInput = z.infer<typeof TransitionSampleSchema>;
