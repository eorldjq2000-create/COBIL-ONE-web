import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { leaveErrorText } from './leaveErrorText';

const t = (value: string) => `T:${value}`;
const CODES = ['EMPLOYEE_NOT_FOUND', 'LEAVE_RANGE_INVALID', 'LEAVE_UNITS_INVALID', 'LEAVE_CROSSES_GRANT_PERIOD',
  'LEAVE_BALANCE_INSUFFICIENT', 'LEAVE_PERIOD_CLOSED', 'INVALID_LEAVE_POLICY', 'LEAVE_TYPE_NOT_REQUESTABLE',
  'LEAVE_HOLIDAYS_UNAVAILABLE', 'LEAVE_SCOPE_MISMATCH', 'INVALID_STATE', 'NOT_FOUND', 'ALREADY_CANCELLED', 'CONFLICT',
  'LEAVE_ADJUST_SELF_FORBIDDEN', 'FORBIDDEN', 'LEAVE_ACCRUAL_OFF', 'LEAVE_ADJUST_OUTSIDE_PERIOD', 'LEAVE_MODE_LOCKED',
  'LEAVE_SETTINGS_INVALID', 'VALIDATION_ERROR', 'TRANSITION_NOT_ALLOWED'];
const FALLBACK = 'T:처리하지 못했습니다. 잠시 뒤 다시 시도하세요.';

it('알려진 code 는 설계 문구를 t 로 감싸 돌려준다', () => {
  expect(leaveErrorText(t, 'LEAVE_BALANCE_INSUFFICIENT')).toBe('T:남은 연차가 부족합니다.');
  expect(leaveErrorText(t, 'LEAVE_SCOPE_MISMATCH')).toBe('T:신청의 지점이 직원 소속 지점과 다릅니다. 반려하고 직원이 다시 신청하게 하세요.');
  expect(leaveErrorText(t, 'LEAVE_HOLIDAYS_UNAVAILABLE')).toBe('T:공휴일 정보를 받지 못해 지금은 처리할 수 없습니다. 잠시 뒤 다시 시도하세요.');
  expect(leaveErrorText(t, 'LEAVE_MODE_LOCKED')).toBe('T:연차 원장 기록이 있어 방식을 바꿀 수 없습니다. 출근 기준은 바꿀 수 있습니다.');
});

it('모르는 code·없는 code 는 기본 문구', () => {
  for (const code of ['WHATEVER', 'NETWORK', null, undefined, '']) expect(leaveErrorText(t, code)).toBe(FALLBACK);
});

it('표의 22개 code 는 모두 서로 다른 문구이고 기본 문구가 아니다', () => {
  const texts = CODES.map(code => leaveErrorText(t, code));
  expect(new Set(texts).size).toBe(CODES.length);
  expect(texts).not.toContain(FALLBACK);
});

it('모든 문구는 4개 언어 파일에 키로 있다', () => {
  const plain = (value: string) => value;
  const keys = [...CODES.map(code => leaveErrorText(plain, code)), leaveErrorText(plain, null)];
  for (const lang of ['ko', 'en', 'ja', 'zh']) {
    const dict = JSON.parse(readFileSync(`src/locales/${lang}.json`, 'utf8')) as Record<string, string>;
    expect(keys.filter(key => !(key in dict)), lang).toEqual([]);
  }
});
