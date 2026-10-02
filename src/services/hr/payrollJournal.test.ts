import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn() }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: vi.fn() }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import {
  buildPayrollJournal,
  buildPayrollPaymentJournal,
  isPayrollMonthLocked,
} from './payrollJournal';

describe('payrollJournal unit tests', () => {
  it('buildPayrollJournal: 총지급·공제·실지급 정상 분개 및 차대 균형 (801/254/253)', () => {
    const journal = buildPayrollJournal({
      payrollId: 'pay-001',
      gross: 4000000,
      deduction: 600000,
      netPay: 3400000,
      date: '2026-09-01',
      employeeName: '홍길동',
      month: '2026-09',
    });

    expect(journal.total_amount).toBe(4000000);
    expect(journal.source).toBe('PAYROLL');
    expect(journal.source_doc_id).toBe('pay-001');
    expect(journal.lines).toHaveLength(3);

    const debitTotal = (journal.lines || []).reduce((acc, l) => acc + l.debit, 0);
    const creditTotal = (journal.lines || []).reduce((acc, l) => acc + l.credit, 0);
    expect(debitTotal).toBe(4000000);
    expect(creditTotal).toBe(4000000);

    expect(journal.lines?.[0]).toEqual({
      account_code: '801',
      account_name: '급여',
      debit: 4000000,
      credit: 0,
      memo: '급여지급 (홍길동)',
    });
    expect(journal.lines?.[1]).toEqual({
      account_code: '254',
      account_name: '예수금',
      debit: 0,
      credit: 600000,
      memo: '급여공제 (홍길동)',
    });
    expect(journal.lines?.[2]).toEqual({
      account_code: '253',
      account_name: '미지급금',
      debit: 0,
      credit: 3400000,
      memo: '급여실지급액 (홍길동)',
    });
  });

  it('buildPayrollJournal: 공제 0 이면 254 계정 줄 없음 및 801/253 균형', () => {
    const journal = buildPayrollJournal({
      payrollId: 'pay-no-deduct',
      gross: 2500000,
      deduction: 0,
      netPay: 2500000,
      date: '2026-09-01',
      employeeName: '김무공제',
      month: '2026-09',
    });

    expect(journal.lines).toHaveLength(2);
    const accounts = (journal.lines || []).map((l) => l.account_code);
    expect(accounts).not.toContain('254');
    expect(accounts).toEqual(['801', '253']);

    const debitTotal = (journal.lines || []).reduce((acc, l) => acc + l.debit, 0);
    const creditTotal = (journal.lines || []).reduce((acc, l) => acc + l.credit, 0);
    expect(debitTotal).toBe(2500000);
    expect(creditTotal).toBe(2500000);
  });

  it('buildPayrollPaymentJournal: 차 253 미지급금 / 대 103 보통예금 균형', () => {
    const journal = buildPayrollPaymentJournal({
      payrollId: 'pay-payment-001',
      netPay: 3400000,
      date: '2026-09-25',
      employeeName: '홍길동',
    });

    expect(journal.total_amount).toBe(3400000);
    expect(journal.source).toBe('PAYROLL_PAYMENT');
    expect(journal.source_doc_id).toBe('pay-payment-001');
    expect(journal.lines).toHaveLength(2);

    expect(journal.lines?.[0]).toEqual({
      account_code: '253',
      account_name: '미지급금',
      debit: 3400000,
      credit: 0,
      memo: '급여지급 완료 (홍길동)',
    });
    expect(journal.lines?.[1]).toEqual({
      account_code: '103',
      account_name: '보통예금',
      debit: 0,
      credit: 3400000,
      memo: '급여지급 완료 (홍길동)',
    });

    const debitTotal = (journal.lines || []).reduce((acc, l) => acc + l.debit, 0);
    const creditTotal = (journal.lines || []).reduce((acc, l) => acc + l.credit, 0);
    expect(debitTotal).toBe(3400000);
    expect(creditTotal).toBe(3400000);
  });

  it('buildPayrollPaymentJournal: netPay <= 0 이면 예외 발생', () => {
    expect(() =>
      buildPayrollPaymentJournal({
        payrollId: 'pay-zero',
        netPay: 0,
        date: '2026-09-25',
        employeeName: '무급',
      })
    ).toThrow('지급 전표의 실지급액은 0보다 커야 합니다.');
  });

  it('isPayrollMonthLocked: 정상 잠금 조회 확인', async () => {
    const mockDbLocked: any = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ locked: true }) }),
            })),
          })),
        })),
      })),
    };
    const isLocked = await isPayrollMonthLocked(mockDbLocked, 'COMP-A', '2026-09');
    expect(isLocked).toBe(true);

    const mockDbUnlocked: any = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ locked: false }) }),
            })),
          })),
        })),
      })),
    };
    const isUnlocked = await isPayrollMonthLocked(mockDbUnlocked, 'COMP-A', '2026-09');
    expect(isUnlocked).toBe(false);

    const mockDbNotFound: any = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({
              get: vi.fn().mockResolvedValue({ exists: false }),
            })),
          })),
        })),
      })),
    };
    const isNotFound = await isPayrollMonthLocked(mockDbNotFound, 'COMP-A', '2026-09');
    expect(isNotFound).toBe(false);
  });
});
