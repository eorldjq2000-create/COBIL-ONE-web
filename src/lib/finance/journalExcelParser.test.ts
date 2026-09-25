import { describe, expect, it } from 'vitest';
import { parseJournalRows } from './journalExcelParser';

describe('journalExcelParser - parseJournalRows', () => {
  it('1. 이카운트형: 일자, 순번, 구분(3=차변, 4=대변), 계정코드, 금액', () => {
    const rows = [
      { 일자: '2026-08-10', 순번: '1', 구분: '3', 계정코드: '830', 금액: 50000, 적요: '사무용품 구입' },
      { 일자: '2026-08-10', 순번: '1', 구분: '4', 계정코드: '103', 금액: 50000, 적요: '사무용품 구입' },
    ];

    const result = parseJournalRows(rows);
    expect(result.errors).toHaveLength(0);
    expect(result.entries).toHaveLength(1);

    const entry = result.entries[0];
    expect(entry.date).toBe('2026-08-10');
    expect(entry.voucher_no).toBe('1');
    expect(entry.total_amount).toBe(50000);
    expect(entry.lines).toHaveLength(2);
    expect(entry.lines[0]).toEqual({
      account_code: '830',
      account_name: '소모품비',
      debit: 50000,
      credit: 0,
      memo: '사무용품 구입',
    });
    expect(entry.lines[1]).toEqual({
      account_code: '103',
      account_name: '보통예금',
      debit: 0,
      credit: 50000,
      memo: '사무용품 구입',
    });
  });

  it('2. 더존형: 월, 일, 계정과목코드, 차변, 대변, 전표번호 없음 -> 합계로 묶음', () => {
    const currentYear = new Date().getFullYear();
    const rows = [
      // 전표 1 (차변 70,000 / 대변 70,000)
      { 월: 7, 일: 15, 계정과목코드: '811', 차변: 70000, 대변: 0, 적요: '팀 회식비' },
      { 월: 7, 일: 15, 계정과목코드: '103', 차변: 0, 대변: 70000, 적요: '팀 회식비' },
      // 전표 2 (차변 120,000 / 대변 120,000)
      { 월: 7, 일: 16, 계정과목코드: '812', 차변: 120000, 대변: 0, 적요: '출장 교통비' },
      { 월: 7, 일: 16, 계정과목코드: '101', 차변: 0, 대변: 120000, 적요: '출장 교통비' },
    ];

    const result = parseJournalRows(rows);
    expect(result.errors).toHaveLength(0);
    expect(result.entries).toHaveLength(2);

    expect(result.entries[0].date).toBe(`${currentYear}-07-15`);
    expect(result.entries[0].total_amount).toBe(70000);
    expect(result.entries[0].lines[0].account_code).toBe('811');
    expect(result.entries[0].lines[1].account_code).toBe('103');

    expect(result.entries[1].date).toBe(`${currentYear}-07-16`);
    expect(result.entries[1].total_amount).toBe(120000);
    expect(result.entries[1].lines[0].account_code).toBe('812');
    expect(result.entries[1].lines[1].account_code).toBe('101');
  });

  it('3. 우리 형식: 날짜, 적요, 계정과목, 차변금액, 대변금액', () => {
    const rows = [
      { 날짜: '2026-07-12', 적요: 'A물산 외상대금 입금', 계정과목: '보통예금', 차변금액: 1500000, 대변금액: 0, 거래처: 'A물산' },
      { 날짜: '2026-07-12', 적요: 'A물산 외상대금 입금', 계정과목: '외상매출금', 차변금액: 0, 대변금액: 1500000, 거래처: 'A물산' },
    ];

    const result = parseJournalRows(rows);
    expect(result.errors).toHaveLength(0);
    expect(result.entries).toHaveLength(1);

    const entry = result.entries[0];
    expect(entry.date).toBe('2026-07-12');
    expect(entry.description).toBe('A물산 외상대금 입금');
    expect(entry.total_amount).toBe(1500000);
    expect(entry.client_name).toBe('A물산');
    expect(entry.lines[0].account_code).toBe('103');
    expect(entry.lines[1].account_code).toBe('108');
  });

  it('4. 콤마 금액 처리: "1,500,000" 문자열 콤마 정상 파싱', () => {
    const rows = [
      { 날짜: '2026-09-01', 적요: '상품 매출', 계정과목: '보통예금', 차변: '1,500,000', 대변: '0' },
      { 날짜: '2026-09-01', 적요: '상품 매출', 계정과목: '상품매출', 차변: '0', 대변: '1,500,000' },
    ];

    const result = parseJournalRows(rows);
    expect(result.errors).toHaveLength(0);
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].total_amount).toBe(1500000);
    expect(result.entries[0].lines[0].debit).toBe(1500000);
    expect(result.entries[0].lines[1].credit).toBe(1500000);
  });

  it('5. 알 수 없는 계정: 추측 코드 부여 금지 및 에러 반환', () => {
    const rows = [
      { 날짜: '2026-09-01', 적요: '이상한 지출', 계정과목: '미확인외계비용', 차변: 30000, 대변: 0 },
      { 날짜: '2026-09-01', 적요: '이상한 지출', 계정과목: '보통예금', 차변: 0, 대변: 30000 },
    ];

    const result = parseJournalRows(rows);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0].row).toBe(2);
    expect(result.errors[0].reason).toContain('알 수 없는 계정');
    expect(result.entries).toHaveLength(0);
  });

  it('6. 차대 불일치: 오류 및 시작 행 번호 반환', () => {
    // 번호 있는 경우
    const rowsWithVoucher = [
      { 날짜: '2026-09-01', 전표번호: 'V-01', 계정코드: '830', 차변: 50000, 대변: 0 },
      { 날짜: '2026-09-01', 전표번호: 'V-01', 계정코드: '103', 차변: 0, 대변: 40000 },
    ];
    const res1 = parseJournalRows(rowsWithVoucher);
    expect(res1.errors).toHaveLength(1);
    expect(res1.errors[0].row).toBe(2);
    expect(res1.errors[0].reason).toContain('합계가 일치하지 않습니다');
    expect(res1.entries).toHaveLength(0);

    // 더존형(번호 없는 경우) 불일치
    const rowsWithoutVoucher = [
      { 날짜: '2026-09-02', 계정코드: '830', 차변: 50000, 대변: 0 },
      { 날짜: '2026-09-02', 계정코드: '103', 차변: 0, 대변: 30000 },
    ];
    const res2 = parseJournalRows(rowsWithoutVoucher);
    expect(res2.errors).toHaveLength(1);
    expect(res2.errors[0].row).toBe(2);
    expect(res2.errors[0].reason).toContain('합계가 일치하지 않습니다');
    expect(res2.entries).toHaveLength(0);
  });

  it('8. 엑셀 실제 행 번호 반영: 3번째 데이터 행 오류 시 row는 4(인덱스 2 + 2)', () => {
    const rows = [
      { 날짜: '2026-09-01', 전표번호: 'V-1', 계정과목: '소모품비', 차변: 10000, 대변: 0 },
      { 날짜: '2026-09-01', 전표번호: 'V-1', 계정과목: '보통예금', 차변: 0, 대변: 10000 },
      { 날짜: '2026-09-01', 전표번호: 'V-2', 계정과목: '미등록외계비용', 차변: 20000, 대변: 0 },
      { 날짜: '2026-09-01', 전표번호: 'V-2', 계정과목: '보통예금', 차변: 0, 대변: 20000 },
    ];
    const result = parseJournalRows(rows);
    const err = result.errors.find((e) => e.row === 4);
    expect(err).toBeDefined();
    expect(err?.reason).toContain('알 수 없는 계정');
  });

  it('7. 1출·2입 현금 처리: 구분 1(현금출금) 및 2(현금입금) 자동 101 현금 분개', () => {
    const rows = [
      // 1출: 소모품비 25,000원 출금 -> 차변 소모품비(830), 대변 현금(101)
      { 날짜: '2026-09-10', 전표번호: '101', 구분: '1', 계정코드: '830', 금액: 25000, 적요: '복사용지 현금 구매' },
      // 2입: 이자수익 15,000원 입금 -> 차변 현금(101), 대변 이자수익(901)
      { 날짜: '2026-09-10', 전표번호: '102', 구분: '2', 계정코드: '901', 금액: 15000, 적요: '현금 이자 수령' },
    ];

    const result = parseJournalRows(rows);
    expect(result.errors).toHaveLength(0);
    expect(result.entries).toHaveLength(2);

    // 첫 번째 전표: 현금출금
    const entry1 = result.entries[0];
    expect(entry1.total_amount).toBe(25000);
    expect(entry1.lines).toHaveLength(2);
    expect(entry1.lines[0]).toEqual({
      account_code: '830',
      account_name: '소모품비',
      debit: 25000,
      credit: 0,
      memo: '복사용지 현금 구매',
    });
    expect(entry1.lines[1]).toEqual({
      account_code: '101',
      account_name: '현금',
      debit: 0,
      credit: 25000,
      memo: '복사용지 현금 구매',
    });

    // 두 번째 전표: 현금입금
    const entry2 = result.entries[1];
    expect(entry2.total_amount).toBe(15000);
    expect(entry2.lines).toHaveLength(2);
    expect(entry2.lines[0]).toEqual({
      account_code: '101',
      account_name: '현금',
      debit: 15000,
      credit: 0,
      memo: '현금 이자 수령',
    });
    expect(entry2.lines[1]).toEqual({
      account_code: '901',
      account_name: '이자수익',
      debit: 0,
      credit: 15000,
      memo: '현금 이자 수령',
    });
  });
});
