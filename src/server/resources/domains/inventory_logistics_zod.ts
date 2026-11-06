import { z } from 'zod';

// 열 타입 → zod 변환 헬퍼. 스키마(0001_init.sql)의 열 타입·제약을 그대로 옮긴다.
export const uuid = () => z.string().uuid();

export const txt = (max = 1000) => z.string().trim().min(1).max(max);

export const date = () =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식이어야 합니다')
    .refine(
      (v) => {
        const d = new Date(`${v}T00:00:00Z`);
        return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
      },
      '존재하지 않는 날짜입니다'
    );

export const ts = () => z.string().datetime({ offset: true });

// bigint 원화 금액: 정수 문자열(18자리). nonneg 는 DB check(amount >= 0)와 맞춘다.
export const krw = (nonneg = false) =>
  z
    .string()
    .regex(nonneg ? /^\d{1,18}$/ : /^-?\d{1,18}$/, '정수 금액이어야 합니다');

// numeric(p,s): 정수부 최대 p-s 자리, 소수부 최대 s 자리 문자열. pos 는 check(> 0).
export const num = (
  p: number,
  s: number,
  kind: 'any' | 'nonneg' | 'pos' = 'any'
) => {
  const sign = kind === 'any' ? '-?' : '';
  const re = new RegExp(`^${sign}\\d{1,${p - s}}(\\.\\d{1,${s}})?$`);
  const base = z.string().regex(re, `numeric(${p},${s}) 형식이어야 합니다`);
  return kind === 'pos'
    ? base.refine((v) => /[1-9]/.test(v), '0보다 커야 합니다')
    : base;
};

export const int4 = (min = 0, max = 2147483647) =>
  z.number().int().min(min).max(max);

export const jsonObj = () => z.record(z.string(), z.unknown());
