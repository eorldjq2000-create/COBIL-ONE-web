import { z } from 'zod';

const INT4_MIN = -2147483648;
const INT4_MAX = 2147483647;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

function isRealDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// 열 타입별 입력 검증기. 인사·결재 묶음 전용이며 모든 객체는 호출부에서 .strict() 한다.
export const f = {
  uuid: () => z.string().uuid(),
  text: (max = 1000) => z.string().trim().max(max),
  rtext: (max = 1000) => z.string().trim().min(1).max(max),
  int: (min = INT4_MIN, max = INT4_MAX) => z.number().int().min(min).max(max),
  date: () => z.string().regex(DATE_RE, 'YYYY-MM-DD').refine(isRealDate),
  ts: () => z.iso.datetime({ offset: true }),
  time: () => z.string().regex(TIME_RE, 'HH:MM[:SS]'),
  bool: () => z.boolean(),
  rec: () => z.record(z.string(), z.unknown()),
  // numeric(p,s): 정수부 최대 p-s 자리, 소수부 최대 s 자리 문자열
  num: (p: number, s: number) =>
    z.string().regex(new RegExp(`^-?\\d{1,${p - s}}(\\.\\d{1,${s}})?$`)),
};

// NOT NULL 이고 기본값이 없는 열은 그대로 필수, 아래 둘은 선택으로 바꾼다.
export const nullable = <T extends z.ZodType>(s: T) => s.optional().nullable();
export const withDefault = <T extends z.ZodType>(s: T) => s.optional();

// readOnly 자원은 POST 가 405 로 막히므로 생성 입력이 없다(빈 strict 객체).
export const noCreate = z.object({}).strict();
