import { z } from 'zod';

// 열 타입별 입력 검증 조각. 0001_init.sql 의 열 정의(NOT NULL·check)와 맞춘다.
export const uuid = () => z.string().uuid();
export const text = (max = 1000) => z.string().trim().min(1).max(max);
export const date = () => z.iso.date();
export const ts = () => z.iso.datetime({ offset: true });
export const int32 = () => z.number().int().min(-2147483648).max(2147483647);
export const jsonObj = () => z.record(z.string(), z.unknown());

// 원화 bigint: 문자열 정수(18자리 이하). nonneg/positive 는 열 check 와 같은 범위.
export const krw = () => z.string().regex(/^-?\d{1,18}$/);
export const krwNonNeg = () => z.string().regex(/^\d{1,18}$/);
export const krwPositive = () => z.string().regex(/^[1-9]\d{0,17}$/);

// numeric(20,6) 양수: 정수부 14자리, 소수부 6자리.
export const qty6Positive = () =>
  z.string().regex(/^(?!0+(\.0+)?$)\d{1,14}(\.\d{1,6})?$/);

// 기본값이 있는 NOT NULL 열(생략 가능, null 불가) / NULL 허용 열(생략·null 가능)
export const opt = <T extends z.ZodType>(s: T) => s.optional();
export const nul = <T extends z.ZodType>(s: T) => s.optional().nullable();

// readOnly 자원은 쓰기 경로가 막혀 있으므로 빈 스키마를 둔다.
export const noInput = () => z.object({}).strict();

// 생성 스키마에서 수정 허용 열만 골라 부분 수정 스키마로 만든다.
export function updateOf(
  create: z.ZodObject<any>,
  keys: readonly string[]
): z.ZodObject<any> {
  const mask: Record<string, true> = {};
  for (const k of keys) mask[k] = true;
  return create.pick(mask).partial().strict();
}
