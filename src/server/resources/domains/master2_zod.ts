import { z } from 'zod';

// 열 타입별 입력 검증 도우미. 서버 공급 열(company_id 등)은 여기서 다루지 않는다.

function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
}

export const uuid = () => z.string().uuid();
export const txt = (max = 1000) => z.string().trim().min(1).max(max);
export const ymd = () =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식이어야 합니다')
    .refine(isRealDate, '존재하지 않는 날짜입니다');
export const ts = () => z.string().datetime({ offset: true });
export const rec = () => z.record(z.string(), z.unknown());
export const int4 = () => z.number().int().min(-2147483648).max(2147483647);
export const int2 = () => z.number().int().min(-32768).max(32767);

// bigint 원화: 정수 문자열(부호 허용, 최대 18자리)
export const krw = () => z.string().regex(/^-?\d{1,18}$/, '정수 문자열이어야 합니다');
// bigint 양수(check > 0 열)
export const posBig = () => z.string().regex(/^[1-9]\d{0,17}$/, '1 이상의 정수 문자열이어야 합니다');

// numeric(p,s): 정수부 최대 p-s 자리, 소수부 최대 s 자리 문자열
export function num(p: number, s: number, unsigned = false) {
  const frac = s > 0 ? `(\\.\\d{1,${s}})?` : '';
  return z
    .string()
    .regex(
      new RegExp(`^${unsigned ? '' : '-?'}\\d{1,${p - s}}${frac}$`),
      `numeric(${p},${s}) 형식이어야 합니다`
    );
}

// numeric(5,2) 이고 0~100 check 가 걸린 비율 열
export const pct = () =>
  num(5, 2, true).refine((v) => Number(v) <= 100, '0~100 이어야 합니다');

// NOT NULL + 기본값 열: 생략 가능, null 불가
export const opt = <T extends z.ZodType>(s: T) => s.optional();
// nullable 열: 생략·null 모두 가능
export const nul = <T extends z.ZodType>(s: T) => s.optional().nullable();

// 수정 스키마: 생성 스키마에서 키·부모 FK 열을 빼고 전부 선택 입력으로
export function upd(
  create: z.ZodObject<any>,
  ...omit: string[]
): z.ZodObject<any> {
  const mask = Object.fromEntries(omit.map((k) => [k, true as const]));
  return create.omit(mask).partial().strict();
}
