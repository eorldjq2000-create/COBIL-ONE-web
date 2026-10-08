import { z } from 'zod';
import { toKstDateString } from '@/lib/kst';

/**
 * strict YYYY-MM-DD 유효 날짜 검증 (윤년 및 실존하는 일자 검증)
 */
export function isValidStrictDateString(val: string): boolean {
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(val)) {
    return false;
  }
  const [year, month, day] = val.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * KST 기준 오늘 또는 미래 일자 검증 (과거 날짜 차단)
 */
export function isFutureOrTodayKst(val: string): boolean {
  const today = toKstDateString();
  return val >= today;
}

export const StrictNeededBySchema = z
  .string()
  .refine(isValidStrictDateString, {
    message: '필요일자는 올바른 YYYY-MM-DD 형식이어야 합니다.',
  })
  .refine(isFutureOrTodayKst, {
    message: '필요일자는 과거 날짜일 수 없습니다.',
  });

export const PurchaseRequestItemSchema = z.object({
  item_id: z
    .string()
    .trim()
    .min(1, '품목 ID는 필수입니다.')
    .max(100, '품목 ID는 100자 이하여야 합니다.'),
  item_name: z.string().trim().min(1).max(100).optional(),
  spec: z.string().trim().max(200).optional(),
  quantity: z
    .number()
    .int('수량은 정수여야 합니다.')
    .positive('수량은 1 이상의 양의 정수여야 합니다.'),
  est_price: z
    .number()
    .int('예상단가는 정수여야 합니다.')
    .min(0, '예상단가는 0 이상이어야 합니다.')
    .optional(),
});

export type PurchaseRequestItemInput = z.infer<typeof PurchaseRequestItemSchema>;

function validateItemsUniqueness(
  items: Array<{ item_id: string }>,
  ctx: z.RefinementCtx
): void {
  const trimmed = items.map((it) => it.item_id.trim());
  if (new Set(trimmed).size !== trimmed.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: '중복된 품목 ID가 존재합니다.',
      path: ['items'],
    });
  }
}

export const PurchaseRequestItemsArraySchema = z
  .array(PurchaseRequestItemSchema)
  .min(1, '품목은 최소 1개 이상이어야 합니다.')
  .max(50, '품목은 최대 50개까지 입력할 수 있습니다.')
  .superRefine(validateItemsUniqueness);

export const CreatePurchaseRequestInputSchema = z.object({
  title: z.string().trim().min(1, '제목은 필수입니다.').max(200),
  reason: z.string().trim().max(1000).optional(),
  needed_by: StrictNeededBySchema,
  department_id: z.string().trim().optional(),
  items: PurchaseRequestItemsArraySchema,
});

export type CreatePurchaseRequestInput = z.infer<
  typeof CreatePurchaseRequestInputSchema
>;

export const UpdatePurchaseRequestInputSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  reason: z.string().trim().max(1000).optional(),
  needed_by: StrictNeededBySchema.optional(),
  department_id: z.string().trim().optional(),
  items: PurchaseRequestItemsArraySchema.optional(),
});

export type UpdatePurchaseRequestInput = z.infer<
  typeof UpdatePurchaseRequestInputSchema
>;

export const SubmitPurchaseRequestInputSchema = z.object({
  pr_id: z.string().trim().min(1, '구매요청 ID는 필수입니다.'),
  memo: z.string().trim().max(500).optional(),
});

export type SubmitPurchaseRequestInput = z.infer<
  typeof SubmitPurchaseRequestInputSchema
>;
