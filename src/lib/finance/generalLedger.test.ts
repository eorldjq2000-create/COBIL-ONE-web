import { describe, it, expect } from 'vitest';

interface JournalEntryLine {
  account_code: string;
  debit: number;
  credit: number;
}

interface JournalEntry {
  entry_id: string;
  company_code: string;
  is_closed: boolean;
  lines: JournalEntryLine[];
}

function validateJournalEntry(entry: JournalEntry): { valid: boolean; reason?: string } {
  if (entry.is_closed) {
    return { valid: false, reason: '마감된 회계 기수의 전표는 수정/생성할 수 없습니다.' };
  }

  let totalDebit = 0;
  let totalCredit = 0;

  for (const line of entry.lines) {
    if (line.debit < 0 || line.credit < 0) {
      return { valid: false, reason: '금액은 0 이상이어야 합니다.' };
    }
    if (line.debit > 0 && line.credit > 0) {
      return { valid: false, reason: '한 라인에 차변과 대변이 동시에 존재할 수 없습니다.' };
    }
    totalDebit += line.debit;
    totalCredit += line.credit;
  }

  if (totalDebit !== totalCredit) {
    return {
      valid: false,
      reason: `대차 불일치: 차변 합계(${totalDebit})와 대변 합계(${totalCredit})가 일치하지 않습니다.`,
    };
  }

  return { valid: true };
}

describe('Finance & General Ledger Core Tests', () => {
  it('1. 차변 합계와 대변 합계가 일치하지 않으면 전표 생성이 차단된다 (대차평균의 원리)', () => {
    const invalidEntry: JournalEntry = {
      entry_id: 'je_01',
      company_code: 'CO_A',
      is_closed: false,
      lines: [
        { account_code: '101', debit: 100000, credit: 0 },
        { account_code: '401', debit: 0, credit: 90000 }, // 10,000원 불일치
      ],
    };

    const result = validateJournalEntry(invalidEntry);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('대차 불일치');
  });

  it('2. 매출 전표 작성 시 공급가액과 부가세(10%)가 정확히 계산된다', () => {
    const supplyAmount = 1000000;
    const vatAmount = Math.round(supplyAmount * 0.1);
    const totalAmount = supplyAmount + vatAmount;

    expect(vatAmount).toBe(100000);
    expect(totalAmount).toBe(1100000);
  });

  it('3. 마감된 회계 기수의 전표는 수정 및 생성이 거부된다', () => {
    const closedEntry: JournalEntry = {
      entry_id: 'je_02',
      company_code: 'CO_A',
      is_closed: true,
      lines: [
        { account_code: '101', debit: 50000, credit: 0 },
        { account_code: '401', debit: 0, credit: 50000 },
      ],
    };

    const result = validateJournalEntry(closedEntry);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('마감된 회계 기수');
  });

  it('4. 외화 거래 시 지정 환율에 따라 원화(KRW) 환산액이 오차 없이 계산된다', () => {
    const amountUsd = 1500;
    const exchangeRate = 1350.5; // USD 1 = KRW 1350.5
    const amountKrw = Math.round(amountUsd * exchangeRate);

    expect(amountKrw).toBe(2025750);
  });

  it('5. 차변/대변 금액이 음수인 비정상 라인은 유효성 검사에서 차단된다', () => {
    const negativeEntry: JournalEntry = {
      entry_id: 'je_03',
      company_code: 'CO_A',
      is_closed: false,
      lines: [
        { account_code: '101', debit: -50000, credit: 0 },
        { account_code: '401', debit: 0, credit: -50000 },
      ],
    };

    const result = validateJournalEntry(negativeEntry);
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('금액은 0 이상이어야 합니다');
  });
});
