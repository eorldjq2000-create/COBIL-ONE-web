import { describe, expect, it } from 'vitest';
import { buildOpeningBalanceEntry } from './openingBalance';

describe('src/lib/finance/openingBalance', () => {
  it('차액 흡수 (차변 > 대변): 375 이월이익잉여금 대변으로 균형 흡수', () => {
    const result = buildOpeningBalanceEntry({
      baseDate: '2025-12-31',
      uid: 'user_admin',
      lines: [
        { account_code: '101', debit: 1000000, credit: 0 }, // 보통예금/현금 차변 100만
        { account_code: '251', debit: 0, credit: 600000 },  // 외상매입금 대변 60만
      ],
    });

    expect(result.status).toBe('POSTED');
    expect(result.source).toBe('OPENING');
    expect(result.type).toBe('MANUAL');
    expect(result.category).toBe('기초잔액');
    expect(result.date).toBe('2025-12-31');
    expect(result.description).toBe('[기초잔액] 2025-12-31 이관');
    expect(result.total_amount).toBe(1000000);
    expect(result.balancing_amount).toBe(400000);
    expect(result.balancing_side).toBe('credit');

    const line375 = result.lines?.find((l) => l.account_code === '375');
    expect(line375).toBeDefined();
    expect(line375?.credit).toBe(400000);
    expect(line375?.debit).toBe(0);
    expect(line375?.account_name).toBe('이월이익잉여금');
  });

  it('차액 흡수 (대변 > 차변): 375 이월이익잉여금 차변으로 균형 흡수', () => {
    const result = buildOpeningBalanceEntry({
      baseDate: '2025-12-31',
      lines: [
        { account_code: '101', debit: 300000, credit: 0 },
        { account_code: '331', debit: 0, credit: 800000 }, // 자본금 대변 80만
      ],
    });

    expect(result.total_amount).toBe(800000);
    expect(result.balancing_amount).toBe(500000);
    expect(result.balancing_side).toBe('debit');

    const line375 = result.lines?.find((l) => l.account_code === '375');
    expect(line375).toBeDefined();
    expect(line375?.debit).toBe(500000);
    expect(line375?.credit).toBe(0);
  });

  it('같은 계정 줄 합치기 및 0줄 제거', () => {
    const result = buildOpeningBalanceEntry({
      baseDate: '2025-12-31',
      lines: [
        { account_code: '101', debit: 300000, credit: 0 },
        { account_code: '101', debit: 200000, credit: 0 },
        { account_code: '108', debit: 0, credit: 0 },       // 0줄 제거 대상
        { account_code: '331', debit: 0, credit: 500000 },
      ],
    });

    expect(result.lines?.length).toBe(2);
    const line101 = result.lines?.find((l) => l.account_code === '101');
    expect(line101?.debit).toBe(500000);
    expect(result.lines?.find((l) => l.account_code === '108')).toBeUndefined();
    expect(result.balancing_amount).toBe(0);
    expect(result.balancing_side).toBeNull();
  });

  it('계정표에 없는 코드 입력 시 에러 throw', () => {
    expect(() =>
      buildOpeningBalanceEntry({
        baseDate: '2025-12-31',
        lines: [{ account_code: '9999', debit: 100000, credit: 0 }],
      })
    ).toThrow('계정표에 없는 계정 코드입니다: 9999');
  });

  it('이미 균형이 맞는 경우 375 계정 추가 없이 정상 완료', () => {
    const result = buildOpeningBalanceEntry({
      baseDate: '2025-12-31',
      lines: [
        { account_code: '101', debit: 500000, credit: 0 },
        { account_code: '331', debit: 0, credit: 500000 },
      ],
    });

    expect(result.total_amount).toBe(500000);
    expect(result.balancing_amount).toBe(0);
    expect(result.balancing_side).toBeNull();
    expect(result.lines?.find((l) => l.account_code === '375')).toBeUndefined();
  });

  it('빈 데이터 또는 모두 0인 경우 예외 발생', () => {
    expect(() =>
      buildOpeningBalanceEntry({
        baseDate: '2025-12-31',
        lines: [],
      })
    ).toThrow('기초잔액 분개 데이터가 비어 있습니다.');

    expect(() =>
      buildOpeningBalanceEntry({
        baseDate: '2025-12-31',
        lines: [{ account_code: '101', debit: 0, credit: 0 }],
      })
    ).toThrow('모든 분개 줄의 금액이 0원입니다.');
  });
});
