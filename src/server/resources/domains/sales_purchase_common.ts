import { z } from 'zod';

// 영업·구매·무역 자원 등록용 열 타입 도우미. 열 정의는 db/migrations 기준이다.
export const uuid = () => z.string().uuid();
export const date = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const ts = () => z.iso.datetime({ offset: true });
export const currency = () => z.string().trim().length(3);
export const text = (max = 1000) => z.string().trim().max(max);
export const reqText = (max = 1000) => text(max).min(1);
export const int = (min: number, max: number) =>
  z.number().int().min(min).max(max);

// bigint 원화 금액: 안전정수 또는 18자리 정수 문자열
export const krw = () =>
  z.union([
    z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    z.string().regex(/^\d{1,18}$/),
  ]);
export const krwSigned = () =>
  z.union([
    z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
    z.string().regex(/^-?\d{1,18}$/),
  ]);

// numeric(p,s): 정수부 최대 p-s 자리, 소수부 최대 s 자리 문자열
export const num = (p: number, s: number) =>
  z.string().regex(new RegExp(`^\\d{1,${p - s}}(\\.\\d{1,${s}})?$`));
export const numSigned = (p: number, s: number) =>
  z.string().regex(new RegExp(`^-?\\d{1,${p - s}}(\\.\\d{1,${s}})?$`));

export const qty = () => num(20, 6); // numeric(20,6)
export const price = () => num(20, 4); // numeric(20,4)
export const fxRate = () => num(20, 10); // numeric(20,10)
export const json = () => z.record(z.string(), z.unknown());

// 외화 스냅숏 열 묶음(견적·수주)
export const fxShape = () => ({
  currency_code: currency().optional(),
  exchange_rate: fxRate().optional().nullable(),
  exchange_rate_source: text().optional().nullable(),
  exchange_rate_date: date().optional().nullable(),
});

function omit(shape: z.ZodRawShape, keys: readonly string[]): z.ZodRawShape {
  const out: Record<string, z.core.$ZodType> = { ...shape };
  for (const k of keys) delete out[k];
  return out;
}

// createSchema + updateSchema(키·부모 FK·확정 금액 열을 뺀 partial). 둘 다 strict.
export function schemas(shape: z.ZodRawShape, noUpdate: readonly string[]) {
  return {
    createSchema: z.object(shape).strict(),
    updateSchema: z.object(omit(shape, noUpdate)).partial().strict(),
  };
}

// readOnly 자원: 생성 스키마만(쓰기 경로는 405 로 막힌다)
export function createOnly(shape: z.ZodRawShape) {
  return { createSchema: z.object(shape).strict() };
}
