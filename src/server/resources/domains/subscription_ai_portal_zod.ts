import { z } from 'zod';

// 열 타입별 입력 검증 조각. 서버 공급 열(회사·지점·상태·감사열)은 쓰지 않는다.
export const uuid = () => z.string().uuid();
export const text = (max = 1000) => z.string().trim().min(1).max(max);
export const date = () => z.iso.date();
export const ts = () => z.iso.datetime({ offset: true });
export const json = () => z.record(z.string(), z.unknown());

export const int = (min = -2147483648, max = 2147483647) =>
  z.number().int().min(min).max(max);

// bigint 정수 문자열(원화·토큰 수량). sign: any=음수 허용, nonneg=0 이상, pos=1 이상
const BIGINT_RE = {
  any: /^-?\d{1,18}$/,
  nonneg: /^\d{1,18}$/,
  pos: /^[1-9]\d{0,17}$/,
  nonzero: /^-?[1-9]\d{0,17}$/,
} as const;
export const big = (sign: keyof typeof BIGINT_RE = 'any') =>
  z.string().regex(BIGINT_RE[sign], '정수 문자열이어야 합니다');

// numeric(p,s): 정수부 최대 p-s 자리, 소수부 최대 s 자리 문자열
export const numeric = (p: number, s: number, signed = true) =>
  z
    .string()
    .regex(
      new RegExp(`^${signed ? '-?' : ''}\\d{1,${p - s}}(\\.\\d{1,${s}})?$`),
      `numeric(${p},${s}) 형식이어야 합니다`
    );
