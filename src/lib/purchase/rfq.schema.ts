import { z } from 'zod';
import {
  isValidStrictDateString,
  isFutureOrTodayKst,
  StrictNeededBySchema,
} from './purchaseRequest.schema';

export const StrictDueDateSchema = z
  .string()
  .refine(isValidStrictDateString, {
    message: '마감일자는 올바른 YYYY-MM-DD 형식이어야 합니다.',
  })
  .refine(isFutureOrTodayKst, {
    message: '마감일자는 과거 날짜일 수 없습니다.',
  });

export const RfqVendorSchema = z.object({
  vendor_id: z.string().trim().min(1, '거래처 ID는 필수입니다.'),
  vendor_name: z.string().trim().min(1).optional(),
});

export type RfqVendorInput = z.infer<typeof RfqVendorSchema>;

export const CreateRfqInputSchema = z
  .object({
    pr_id: z.string().trim().min(1, '구매요청 ID는 필수입니다.'),
    title: z.string().trim().min(1).max(200).optional(),
    due_date: StrictDueDateSchema,
    vendors: z
      .array(RfqVendorSchema)
      .min(2, '거래처는 최소 2곳 이상 지정해야 합니다.')
      .max(10, '거래처는 최대 10곳까지 지정할 수 있습니다.'),
  })
  .superRefine((val, ctx) => {
    const ids = val.vendors.map((v) => v.vendor_id.trim());
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '거래처 목록에 중복된 거래처가 존재합니다.',
        path: ['vendors'],
      });
    }
  });

export type CreateRfqInput = z.infer<typeof CreateRfqInputSchema>;

export const QuoteLineSchema = z.object({
  item_id: z.string().trim().min(1, '품목 ID는 필수입니다.'),
  unit_price: z
    .number()
    .int('단가는 정수여야 합니다.')
    .positive('단가는 0보다 큰 양수여야 합니다.')
    .max(Number.MAX_SAFE_INTEGER, '단가가 안전 정수 범위를 초과했습니다.'),
  lead_time_days: z
    .number()
    .int('납기는 정수여야 합니다.')
    .min(0, '납기는 0 이상이어야 합니다.')
    .optional(),
  moq: z
    .number()
    .int('최소주문수량은 정수여야 합니다.')
    .positive('최소주문수량은 양수여야 합니다.')
    .optional(),
});

export type QuoteLineInput = z.infer<typeof QuoteLineSchema>;

export const SubmitQuoteInputSchema = z.object({
  vendor_id: z.string().trim().min(1, '거래처 ID는 필수입니다.'),
  lines: z.array(QuoteLineSchema).min(1, '최소 1개 이상의 견적 품목이 필요합니다.'),
  valid_until: z
    .string()
    .refine(isValidStrictDateString, {
      message: '유효기간은 올바른 YYYY-MM-DD 날짜여야 합니다.',
    })
    .optional(),
  memo: z.string().trim().max(1000).optional(),
});

export type SubmitQuoteInput = z.infer<typeof SubmitQuoteInputSchema>;

export interface ValidateQuoteOptions {
  strictOneToOne?: boolean;
}

export interface QuoteValidationResult {
  success: boolean;
  error?: string;
}

/**
 * 견적 품목이 RFQ 품목과 일치하는지 검증
 * - 없는 품목(모르는 품목) 거절
 * - 중복 품목 거절
 * - strictOneToOne인 경우 누락 품목 거절
 */
export function validateQuoteLines(
  rfqItems: Array<{ item_id: string }>,
  quoteLines: Array<{ item_id: string; unit_price: number }>,
  options: ValidateQuoteOptions = { strictOneToOne: true }
): QuoteValidationResult {
  const rfqIdSet = new Set(rfqItems.map((i) => i.item_id.trim()));
  const seenLineIds = new Set<string>();

  for (const line of quoteLines) {
    const trimmedId = line.item_id.trim();
    if (!rfqIdSet.has(trimmedId)) {
      return {
        success: false,
        error: `RFQ에 존재하지 않는 품목입니다: ${trimmedId}`,
      };
    }
    if (seenLineIds.has(trimmedId)) {
      return {
        success: false,
        error: `견적에 중복된 품목이 포함되어 있습니다: ${trimmedId}`,
      };
    }
    seenLineIds.add(trimmedId);

    if (
      typeof line.unit_price !== 'number' ||
      !Number.isInteger(line.unit_price) ||
      line.unit_price <= 0 ||
      line.unit_price > Number.MAX_SAFE_INTEGER
    ) {
      return {
        success: false,
        error: `단가가 유효하지 않습니다(양의 safe integer 필요): ${line.unit_price}`,
      };
    }
  }

  if (options.strictOneToOne && seenLineIds.size !== rfqIdSet.size) {
    return {
      success: false,
      error: 'RFQ 품목 전체와 1:1로 일치해야 합니다(일부 품목 누락).',
    };
  }

  return { success: true };
}

export const AwardRfqInputSchema = z.object({
  vendor_id: z.string().trim().min(1, '낙찰 거래처 ID는 필수입니다.'),
  expected_date: StrictNeededBySchema,
  reason: z.string().trim().max(1000).optional(),
});

export type AwardRfqInput = z.infer<typeof AwardRfqInputSchema>;
