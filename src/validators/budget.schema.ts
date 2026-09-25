import { z } from 'zod';
import { findAccount } from '@/lib/finance/accountChart';

// 공통 검증 부품 (SPEC §5)
export const YearSchema = z
  .string()
  .regex(/^\d{4}$/, '연도는 4자리 숫자(YYYY)여야 합니다')
  .refine(y => +y >= 2000 && +y <= 2100, '연도는 2000~2100년 사이여야 합니다');

export const YearMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, '연월 형식(YYYY-MM)이어야 합니다');

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, '날짜 형식(YYYY-MM-DD)이어야 합니다')
  .refine(s => {
    const d = new Date(`${s}T00:00:00Z`);
    return !isNaN(+d) && d.toISOString().slice(0, 10) === s;
  }, '유효한 달력 날짜여야 합니다');

export const DocIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[^/]+$/, '문서 ID에 슬래시(/)를 포함할 수 없습니다')
  .refine(s => s !== '.' && s !== '..', '유효하지 않은 문서 ID입니다');

export const DeptKeySchema = z.union([z.literal('COMMON'), DocIdSchema]);

export const WonSchema = z
  .number()
  .int('금액은 정수여야 합니다')
  .min(0, '금액은 0 이상이어야 합니다')
  .max(1_000_000_000_000, '금액은 1조 원 이하여야 합니다');

export const BlockPctSchema = z
  .number()
  .int('차단 비율은 정수 퍼센트여야 합니다')
  .min(50, '차단 비율은 50% 이상이어야 합니다')
  .max(300, '차단 비율은 300% 이하여야 합니다');

export const ExpenseAccountSchema = z
  .string()
  .regex(/^8\d{2}$/, '비용 계정 코드(8xx)여야 합니다')
  .refine(c => findAccount(c)?.category === '비용', '비용 계정이어야 합니다');

export const IdemKeySchema = z.string().uuid('멱등성 키는 UUID 형식이어야 합니다');

// 1. 예산 조회 쿼리 (GET /api/finance/budget)
export const BudgetQuerySchema = z
  .object({
    year: YearSchema.optional(),
    month: YearMonthSchema.optional(),
  })
  .strict();

export type BudgetQuery = z.infer<typeof BudgetQuerySchema>;

// 2. 예산 할당 생성/수정 (POST /api/finance/budget)
export const BudgetAllocationInputSchema = z
  .object({
    type: z.literal('ALLOCATION'),
    year: YearSchema,
    dept_id: DeptKeySchema,
    total_allocated: WonSchema,
    block_from_pct: BlockPctSchema.nullable().default(null),
    account_limits: z
      .record(
        ExpenseAccountSchema,
        z
          .object({
            amount: WonSchema.min(1, '계정 한도는 1원 이상이어야 합니다'),
            period: z.enum(['MONTH', 'YEAR']),
            block_from_pct: BlockPctSchema.nullable().default(null),
          })
          .strict()
      )
      .refine(r => Object.keys(r).length <= 30, '계정별 한도는 최대 30개까지 설정 가능합니다')
      .default({}),
  })
  .strict();

export type BudgetAllocationInput = z.infer<typeof BudgetAllocationInputSchema>;

// 3. 예산 정책 수정 (PUT /api/finance/budget/policy)
export const BudgetPolicyPutSchema = z
  .object({
    controlled_accounts: z
      .array(ExpenseAccountSchema)
      .max(30, '통제 계정은 최대 30개까지 지정 가능합니다')
      .refine(a => new Set(a).size === a.length, '중복된 계정 코드가 있습니다'),
    quick_expense: z
      .object({
        single_max: WonSchema,
        monthly_max: WonSchema,
      })
      .strict(),
  })
  .strict();

export type BudgetPolicyPut = z.infer<typeof BudgetPolicyPutSchema>;

// 4. 전표 목록 조회 쿼리 (GET /api/finance/budget/entries)
export const BudgetEntriesQuerySchema = z
  .object({
    year: YearSchema,
    department_id: DeptKeySchema.optional(),
    unassigned: z.literal('1').optional(),
    post_review: z.literal('1').optional(),
    pending: z.literal('1').optional(),
  })
  .strict()
  .refine(data => {
    const filters = [
      data.department_id !== undefined,
      data.unassigned !== undefined,
      data.post_review !== undefined,
      data.pending !== undefined,
    ].filter(Boolean);
    return filters.length === 1;
  }, '정확히 하나의 필터(department_id, unassigned, post_review, pending)를 지정해야 합니다');

export type BudgetEntriesQuery = z.infer<typeof BudgetEntriesQuerySchema>;

// 5. 전표 재배정 및 사후 검토 액션 (POST /api/finance/budget/entries)
const isUniqueArray = (arr: string[]) => new Set(arr).size === arr.length;

export const BudgetEntriesActionSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('ASSIGN'),
      journal_ids: z
        .array(DocIdSchema)
        .min(1, '최소 1개 이상의 전표를 지정해야 합니다')
        .max(100, '한 번에 최대 100건까지 재배정할 수 있습니다')
        .refine(isUniqueArray, '중복된 전표 ID가 있습니다'),
      department_id: DeptKeySchema.nullable(),
    })
    .strict(),
  z
    .object({
      action: z.literal('MARK_REVIEWED'),
      journal_ids: z
        .array(DocIdSchema)
        .min(1, '최소 1개 이상의 전표를 지정해야 합니다')
        .max(100, '한 번에 최대 100건까지 검토 처리할 수 있습니다')
        .refine(isUniqueArray, '중복된 전표 ID가 있습니다'),
    })
    .strict(),
]);

export type BudgetEntriesAction = z.infer<typeof BudgetEntriesActionSchema>;
