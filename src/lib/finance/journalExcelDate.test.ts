import { describe, expect, it } from 'vitest';
import { parseDate } from './journalExcelDate';
import { parseJournalRows } from './journalExcelParser';

describe('journalExcelDate - parseDate & date parsing tests', () => {
  it('1. parseDate: 엑셀 일련번호 숫자 변환 (46000 -> 2025-12-09)', () => {
    const res = parseDate(46000);
    expect(res.error).toBeUndefined();
    expect(res.date).toBe('2025-12-09');
  });

  it('2. parseDate: 월과 일 조합 해석 (연도 지정 없을 시 올해 KST 기본값)', () => {
    const currentYear = new Date().getFullYear();
    const res = parseDate(undefined, '7', '15');
    expect(res.error).toBeUndefined();
    expect(res.date).toBe(`${currentYear}-07-15`);
  });

  it('2-1. parseDate: 월과 일 조합 시 연도 컬럼 값이 있으면 해당 연도 적용', () => {
    const res = parseDate(undefined, '5', '12', 2024);
    expect(res.error).toBeUndefined();
    expect(res.date).toBe('2024-05-12');
  });

  it('2-2. parseDate 달력 검증: 2026-02-30 유효하지 않은 날짜 오류', () => {
    const res = parseDate('2026-02-30');
    expect(res.error).toBeDefined();
    expect(res.error).toContain('유효하지 않은 달력 날짜');
  });

  it('2-3. parseDate 달력 검증: 2026-13-01 존재하지 않는 월 오류', () => {
    const res = parseDate('2026-13-01');
    expect(res.error).toBeDefined();
    expect(res.error).toContain('유효하지 않은 달력 날짜');
  });

  it('3. parseDate: 다양한 날짜 문자열 포맷 지원 (YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD, YYYYMMDD)', () => {
    expect(parseDate('2026-08-10').date).toBe('2026-08-10');
    expect(parseDate('2026/8/5').date).toBe('2026-08-05');
    expect(parseDate('2026.8.5').date).toBe('2026-08-05');
    expect(parseDate('20260805').date).toBe('2026-08-05');
  });

  it('4. parseDate: 유효 범위(2000~2100) 초과 시 에러 반환', () => {
    const resNum = parseDate(100);
    expect(resNum.error).toContain('유효 범위(2000~2100)');
    const resStr = parseDate('46000');
    expect(resStr.error).toContain('유효 범위(2000~2100)');
  });

  it('5. parseDate: 날짜 누락 및 형식 불량 시 에러 반환', () => {
    expect(parseDate('').error).toContain('날짜가 누락되었습니다');
    expect(parseDate('invalid-date').error).toContain('날짜 형식이 올바르지 않습니다');
  });

  it('9. 엑셀 일련번호 날짜 변환 (parseJournalRows 연동): 숫자 46000 -> 2025-12-09', () => {
    const rows = [
      { 날짜: 46000, 전표번호: 'V-01', 계정코드: '830', 차변: 50000, 대변: 0 },
      { 날짜: 46000, 전표번호: 'V-01', 계정코드: '103', 차변: 0, 대변: 50000 },
    ];
    const result = parseJournalRows(rows);
    expect(result.errors).toHaveLength(0);
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].date).toBe('2025-12-09');
  });

  it('10. 연도 46000 문자열 입력 시 날짜 유효 범위(2000~2100) 오류 반환 (parseJournalRows 연동)', () => {
    const rows = [
      { 날짜: '46000', 전표번호: 'V-01', 계정코드: '830', 차변: 50000, 대변: 0 },
      { 날짜: '46000', 전표번호: 'V-01', 계정코드: '103', 차변: 0, 대변: 50000 },
    ];
    const result = parseJournalRows(rows);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0].row).toBe(2);
    expect(result.errors[0].reason).toContain('유효 범위(2000~2100)');
    expect(result.entries).toHaveLength(0);
  });
});
