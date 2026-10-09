import { describe, it, expect } from 'vitest';
import { taxIssueWindow } from './issueWindow';

describe('taxInvoice/issueWindow (시험 1: D11 발행 기한 판정)', () => {
  it('2026-09-15 공급 · 오늘 10-09 → ON_TIME (10-10 토요일로 10-12 이월)', () => {
    // 2026-10-10은 토요일, 10-11은 일요일 → 10-12(월)로 이월
    const result = taxIssueWindow('2026-09-15', '2026-10-09', []);
    expect(result.state).toBe('ON_TIME');
    expect(result.deadline).toBe('2026-10-12');
  });

  it('2026-08-20 공급 · 오늘 2026-10-10 → LATE (2기 확정신고 기한 2027-01-25)', () => {
    // 8월 공급분의 정상 기한은 9월 10일(목). 오늘 10월 10일은 정상 기한 초과, 확정신고 기한 2027-01-25(월) 이내
    const result = taxIssueWindow('2026-08-20', '2026-10-10', []);
    expect(result.state).toBe('LATE');
    expect(result.deadline).toBe('2027-01-25');
  });

  it('2026-06-30 공급 · 오늘 2026-10-10 → EXPIRED (1기 기한 2026-07-25 토요일 → 07-27)', () => {
    // 2026-07-25는 토요일 → 07-27(월)로 이월. 10월 10일은 07-27을 지남
    const result = taxIssueWindow('2026-06-30', '2026-10-10', []);
    expect(result.state).toBe('EXPIRED');
    expect(result.deadline).toBe('2026-07-27');
  });

  it('2026-07-27 오늘 + 6월 공급(2026-06-30) → LATE (확정신고 마지막 날)', () => {
    // 2026-07-27이 1기 확정신고 기한 마지막 날 당일이므로 LATE
    const result = taxIssueWindow('2026-06-30', '2026-07-27', []);
    expect(result.state).toBe('LATE');
    expect(result.deadline).toBe('2026-07-27');
  });

  it('2026-12-31 공급 → 2기 확정신고 기한 2027-01-25(월)', () => {
    const resultOnTime = taxIssueWindow('2026-12-31', '2027-01-05', []);
    // 익월 10일인 2027-01-10은 일요일 → 01-11(월)로 이월
    expect(resultOnTime.state).toBe('ON_TIME');
    expect(resultOnTime.deadline).toBe('2027-01-11');

    const resultLate = taxIssueWindow('2026-12-31', '2027-01-20', []);
    expect(resultLate.state).toBe('LATE');
    expect(resultLate.deadline).toBe('2027-01-25');
  });

  it('공휴일 목록이 비었을 때 주말만 이월', () => {
    // 2026-09-15 공급, 빈 공휴일 배열 전달 → 10-10(토), 10-11(일) → 10-12(월)
    const result = taxIssueWindow('2026-09-15', '2026-09-20', []);
    expect(result.state).toBe('ON_TIME');
    expect(result.deadline).toBe('2026-10-12');
  });

  it('공휴일이 겹치면 다음 평일로 추가 이월', () => {
    // 10-12(월)이 대체공휴일로 등록된 경우 10-13(화)로 이월
    const holidays = ['2026-10-12'];
    const result = taxIssueWindow('2026-09-15', '2026-09-20', holidays);
    expect(result.deadline).toBe('2026-10-13');
  });

  it('미래 작성일 입력 시 예외 발생', () => {
    expect(() => taxIssueWindow('2026-10-15', '2026-10-10', [])).toThrow(/미래 작성일/);
  });

  it('잘못된 날짜 형식 입력 시 예외 발생', () => {
    expect(() => taxIssueWindow('2026/10/10', '2026-10-10', [])).toThrow(/날짜 형식/);
    expect(() => taxIssueWindow('2026-02-31', '2026-03-01', [])).toThrow(/존재하지 않는 날짜/);
  });
});
