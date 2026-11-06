import { z } from 'zod';

// 열 타입별 입력 검증 조각. 길이·자릿수는 db/migrations/0001_init.sql 의 열 정의 그대로다.

export const uuid = () => z.string().uuid();

/** text 열. 열 길이 제약이 없어 1000자로 제한한다. */
export const text = (max = 1000) => z.string().trim().min(1).max(max);

/** bigint 원화 금액/수치 문자열. sign: any 는 음수 허용, nonneg 는 0 이상. */
export const bigintStr = (sign: 'any' | 'nonneg' = 'any') =>
  z.string().regex(sign === 'any' ? /^-?\d{1,18}$/ : /^\d{1,18}$/);

/**
 * numeric(p,s) 문자열. 정수부 최대 p-s 자리, 소수부 최대 s 자리.
 * sign: any 음수 허용, nonneg 0 이상, pos 0 초과.
 */
export const numericStr = (p: number, s: number, sign: 'any' | 'nonneg' | 'pos' = 'any') => {
  const body = `\\d{1,${p - s}}(\\.\\d{1,${s}})?`;
  const re = new RegExp(`^${sign === 'any' ? '-?' : ''}${body}$`);
  const base = z.string().regex(re);
  return sign === 'pos' ? base.refine((v) => Number(v) > 0) : base;
};

export const int4 = () => z.number().int().min(-2147483648).max(2147483647);

/** YYYY-MM-DD 이고 실제 달력에 있는 날짜 */
export const dateStr = () =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((v) => {
      const d = new Date(`${v}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
    });

export const tstz = () => z.string().datetime({ offset: true });

export const jsonObject = () => z.record(z.string(), z.unknown());

/** NULL 허용 열: 생략하거나 null 로 보낼 수 있다. */
export const opt = <T extends z.ZodType>(schema: T) => schema.nullable().optional();

/** 상태 전이를 가진 자원 공통 설정: 첫 상태에서만 수정할 수 있다. */
export const stateful = (
  first: string,
  transitions: Record<string, readonly string[]>
) => ({
  initialStatus: first,
  editableStatuses: [first] as readonly string[],
  transitions,
});

/** 수요예측·MPS·MRP·CRP 공통 전이(도메인 지도 11절). FAILED 는 같은 절의 "실패 시 FAILED 후 재실행". */
export const PLAN_RUN_TRANSITIONS = {
  DRAFT: ['RUNNING'],
  RUNNING: ['CALCULATED', 'FAILED'],
  CALCULATED: ['FROZEN', 'RELEASED'],
  FAILED: ['RUNNING'],
} as const;