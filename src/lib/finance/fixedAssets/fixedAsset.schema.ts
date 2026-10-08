import { z } from 'zod';
import { assertStrictKstDate } from '@/lib/finance/strictDate';

export const MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export function assertMonthFormat(ym: string): void {
  if (typeof ym !== 'string' || !MONTH_REGEX.test(ym)) {
    throw new Error(`유효하지 않은 월 형식입니다 (YYYY-MM 필수): ${ym}`);
  }
}

export function assertDepStartAligned(acquiredYm: string, depStartYm: string): void {
  assertMonthFormat(acquiredYm);
  assertMonthFormat(depStartYm);
  const [y1, m1] = acquiredYm.split('-').map(Number);
  const [y2, m2] = depStartYm.split('-').map(Number);
  const diff = (y2 - y1) * 12 + (m2 - m1);
  if (diff < 0) {
    throw new Error(`상각 시작월(${depStartYm})은 취득월(${acquiredYm})보다 앞설 수 없습니다.`);
  }
  if (diff % 12 !== 0) {
    throw new Error(
      `정률법 기초누계액 자산은 서비스연도 경계(12개월 주기)에서만 시작할 수 있습니다: 차이 ${diff}개월`
    );
  }
}

const safePositiveInt = z
  .number()
  .int('금액은 정수여야 합니다.')
  .positive('금액은 양수여야 합니다.')
  .refine((n) => Number.isSafeInteger(n), '안전한 정수 범위를 초과했습니다.');

const safeNonNegativeInt = z
  .number()
  .int('금액은 정수여야 합니다.')
  .nonnegative('금액은 0 이상이어야 합니다.')
  .refine((n) => Number.isSafeInteger(n), '안전한 정수 범위를 초과했습니다.');

export const CreateFixedAssetSchema = z
  .object({
    name: z.string().trim().min(1, '자산명은 필수입니다.').max(100),
    category: z.string().trim().min(1).max(40).optional().default('기타'),
    asset_account_code: z.literal('212').optional().default('212'),
    acquired_at: z.string().refine((d) => {
      try {
        assertStrictKstDate(d);
        return true;
      } catch {
        return false;
      }
    }, '유효한 KST 날짜(YYYY-MM-DD)여야 합니다.'),
    dep_start_month: z.string().regex(MONTH_REGEX, '유효한 월(YYYY-MM)이어야 합니다.').optional(),
    cost: safePositiveInt,
    residual_value: safeNonNegativeInt.optional().default(0),
    useful_life_years: z
      .number()
      .int('내용연수는 정수여야 합니다.')
      .min(1, '내용연수는 최소 1년입니다.')
      .max(50, '내용연수는 최대 50년입니다.'),
    method: z.enum(['STRAIGHT_LINE', 'DECLINING_BALANCE']),
    opening_accumulated: safeNonNegativeInt.optional().default(0),
    department_id: z.string().nullable().optional(),
    acquisition_journal_id: z.string().nullable().optional(),
    memo: z.string().max(500).optional().nullable(),
  })
  .refine((data) => data.residual_value < data.cost, {
    message: '잔존가액은 취득원가보다 작아야 합니다.',
    path: ['residual_value'],
  })
  .refine(
    (data) => {
      const acqYm = data.acquired_at.slice(0, 7);
      const depYm = data.dep_start_month || acqYm;
      return depYm >= acqYm;
    },
    {
      message: '상각 시작월은 취득월보다 앞설 수 없습니다.',
      path: ['dep_start_month'],
    }
  )
  .refine(
    (data) => data.opening_accumulated <= data.cost - data.residual_value,
    {
      message: '기초누계액은 취득원가 - 잔존가액을 초과할 수 없습니다.',
      path: ['opening_accumulated'],
    }
  )
  .refine(
    (data) => {
      if (data.method === 'DECLINING_BALANCE' && data.opening_accumulated > 0) {
        const acqYm = data.acquired_at.slice(0, 7);
        const depYm = data.dep_start_month || acqYm;
        try {
          assertDepStartAligned(acqYm, depYm);
          return true;
        } catch {
          return false;
        }
      }
      return true;
    },
    {
      message: '정률법 기초누계액 자산은 서비스연도 경계(12개월 주기)에서만 시작할 수 있습니다.',
      path: ['dep_start_month'],
    }
  );

export type CreateFixedAssetInput = z.infer<typeof CreateFixedAssetSchema>;

export const UpdateFixedAssetSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  category: z.string().trim().min(1).max(40).optional(),
  department_id: z.string().nullable().optional(),
  memo: z.string().max(500).nullable().optional(),
});

export type UpdateFixedAssetInput = z.infer<typeof UpdateFixedAssetSchema>;

export const DisposeFixedAssetSchema = z.object({
  disposed_at: z.string().refine((d) => {
    try {
      assertStrictKstDate(d);
      return true;
    } catch {
      return false;
    }
  }, '유효한 KST 날짜(YYYY-MM-DD)여야 합니다.'),
  disposal_proceeds: safeNonNegativeInt,
  memo: z.string().max(500).optional().nullable(),
});

export type DisposeFixedAssetInput = z.infer<typeof DisposeFixedAssetSchema>;

export const RunDepreciationSchema = z.object({
  month: z.string().regex(MONTH_REGEX, '유효한 월(YYYY-MM)이어야 합니다.'),
  asset_id: z.string().min(1).optional(),
});

export type RunDepreciationInput = z.infer<typeof RunDepreciationSchema>;
