import { describe, expect, it } from 'vitest';
import { adminLeaveStatusLabel, leaveStatusLabel, suggestedHours, weekdayCount } from './leaveDisplay';

const t = (value: string) => value;

describe('leaveDisplay', () => {
  it('본인 표시 상태 라벨은 철회와 승인 취소를 나눈다', () => {
    expect(['SUBMITTED', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'CANCELLED', 'DRAFT', 'ODD'].map(s => leaveStatusLabel(t, s)))
      .toEqual(['제출', '승인', '반려', '철회', '승인 취소', '초안', 'ODD']);
  });
  it('관리자 목록 라벨은 CANCELLED 를 철회로 보인다', () => {
    expect(['SUBMITTED', 'APPROVED', 'REJECTED', 'CANCELLED', 'DRAFT'].map(s => adminLeaveStatusLabel(t, s)))
      .toEqual(['제출', '승인', '반려', '철회', '초안']);
  });
  it('평일 수는 양 끝을 포함하고 토·일을 뺀다', () => {
    expect(weekdayCount('2026-11-20', '2026-11-23')).toBe(2);
    expect(weekdayCount('2026-11-21', '2026-11-22')).toBe(0);
    expect(weekdayCount('2026-11-23', '2026-11-27')).toBe(5);
    expect(weekdayCount('2026-11-23', '2026-11-23')).toBe(1);
    expect(weekdayCount('2026-11-24', '2026-11-23')).toBe(0);
  });
  it('제안 시간은 평일 수×8 — 같은 평일 8, 주말만이면 0', () => {
    expect(suggestedHours('2026-11-23', '2026-11-23')).toBe(8);
    expect(suggestedHours('2026-11-20', '2026-11-23')).toBe(16);
    expect(suggestedHours('2026-11-23', '2026-11-27')).toBe(40);
    expect(suggestedHours('2026-11-21', '2026-11-22')).toBe(0);
    expect(suggestedHours('2026-11-21', '2026-11-21')).toBe(0);
    expect(suggestedHours('2026-11-24', '2026-11-23')).toBe(0);
  });
});
