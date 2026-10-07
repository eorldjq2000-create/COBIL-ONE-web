import { z } from 'zod';

export const LineSchema = z.object({
  account_code: z.string().trim().min(1, '계정 코드가 필요합니다.'),
  account_name: z.string().optional().nullable(),
  debit: z.number().int().nonnegative('차변 금액은 0 이상의 정수여야 합니다.').default(0),
  credit: z.number().int().nonnegative('대변 금액은 0 이상의 정수여야 합니다.').default(0),
  memo: z.string().optional().nullable(),
}).refine(
  (l) => (l.debit > 0 && l.credit === 0) || (l.credit > 0 && l.debit === 0) || (l.debit === 0 && l.credit === 0),
  { message: '한 줄에는 차변 또는 대변 중 하나만 0보다 커야 합니다.' }
);

export const PostBodySchema = z.object({
  base_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '유효한 기준일자(YYYY-MM-DD) 형식이어야 합니다.'),
  lines: z.array(LineSchema).min(1, '최소 1개 이상의 분개 줄이 필요합니다.').max(200, '분개 줄은 최대 200개까지 가능합니다.'),
});

export interface RouteError extends Error {
  status?: number;
  code?: string;
}

export interface FirestoreTx {
  get(refOrQuery: unknown): Promise<{
    exists?: boolean;
    forEach?: (cb: (doc: { id: string; data: () => Record<string, unknown> }) => void) => void;
    data?: () => unknown;
  }>;
  set(ref: unknown, data: unknown): unknown;
}
