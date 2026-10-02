import { describe, it, expect, vi, beforeEach } from 'vitest';
import { hrService } from './hr.service';

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') } }));

describe('hrService.createPayroll', () => {
  let mockDb: any;
  let batchSets: any[];
  let batchCreates: any[];
  let batchCommitCalled: boolean;

  beforeEach(() => {
    batchSets = [];
    batchCreates = [];
    batchCommitCalled = false;
    const mockBatch = {
      set: vi.fn((ref: any, data: any) => { batchSets.push({ ref, data }); }),
      create: vi.fn((ref: any, data: any) => { batchCreates.push({ ref, data }); }),
      commit: vi.fn(async () => { batchCommitCalled = true; }),
    };
    mockDb = {
      collection: vi.fn((col: string) => ({
        doc: vi.fn((docId?: string) => ({
          collection: vi.fn((subCol: string) => ({
            doc: vi.fn((subId?: string) => ({ id: subId || `mock-${subCol}-id`, path: `Companies/${docId}/${subCol}/${subId || `mock-${subCol}-id`}` })),
          })),
        })),
      })),
      batch: vi.fn(() => mockBatch),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  it('수당 7종 포함 총지급·공제 7종·실지급으로 801/254/253 차대 일치 및 batch 커밋', async () => {
    const payload = {
      month: '2026-09', employee_name: '홍길동',
      base_salary: 3000000, bonus: 500000, meals: 200000, car_allowance: 100000,
      child_allowance: 100000, tenure_allowance: 50000, other_allowance: 50000,
      health: 140000, long_term_care: 18000, pension: 180000, employment: 36000,
      income_tax: 150000, local_tax: 15000, other_deduction: 61000,
      net_pay: 3400000, created_by: 'hr-admin',
    };

    const result = await hrService.createPayroll('COMP_A', payload, { hasFinanceSubscription: true });
    expect(result.id).toBeDefined();
    expect(batchCommitCalled).toBe(true);
    expect(batchSets).toHaveLength(2);

    const payrollDoc = batchSets.find((s) => s.ref.path.includes('Payrolls'));
    const journalDoc = batchSets.find((s) => s.ref.path.includes('JournalEntries'));
    expect(payrollDoc).toBeDefined();
    expect(journalDoc).toBeDefined();

    const journal = journalDoc.data;
    expect(journal.type).toBe('MANUAL');
    expect(journal.status).toBe('DRAFT');
    expect(journal.source).toBe('PAYROLL');
    expect(journal.source_doc_id).toBe(payrollDoc.ref.id);
    expect(journal.date).toBe('2026-09-01');
    expect(journal.total_amount).toBe(4000000);

    // 차변 801 / 대변 254 / 대변 253
    expect(journal.lines).toHaveLength(3);
    expect(journal.lines[0]).toEqual({ account_code: '801', account_name: '급여', debit: 4000000, credit: 0, memo: '급여지급 (홍길동)' });
    expect(journal.lines[1]).toEqual({ account_code: '254', account_name: '예수금', debit: 0, credit: 600000, memo: '급여공제 (홍길동)' });
    expect(journal.lines[2]).toEqual({ account_code: '253', account_name: '미지급금', debit: 0, credit: 3400000, memo: '급여실지급액 (홍길동)' });
  });

  it('총지급 - 공제 ≠ 실지급 시 400 오류 거부 및 쓰기 0회 (Payrolls 및 JournalEntries 모두 미생성)', async () => {
    const invalidPayload = {
      month: '2026-09',
      employee_name: '김변조',
      base_salary: 3000000,
      bonus: 500000,
      health: 100000,
      net_pay: 3900000,
      created_by: 'attacker',
    };

    await expect(hrService.createPayroll('COMP_A', invalidPayload)).rejects.toThrow(
      '총지급액에서 공제액을 차감한 금액이 실지급액(net_pay)과 일치하지 않습니다.'
    );
    expect(batchSets.length).toBe(0);
    expect(batchCommitCalled).toBe(false);
  });

  it('알바 형식(base_salary·bonus·deduction 만, net_pay 없음) → 저장 성공, net_pay = base+bonus-deduction, 전표 801/254/253', async () => {
    const albaPayload = {
      month: '2026-09',
      employee_name: '이알바',
      base_salary: 1000000,
      bonus: 200000, // 총지급 = 1,200,000
      deduction: 39600, // 합계 공제만 전달
      // net_pay 없음 -> 서버가 1,200,000 - 39,600 = 1,160,400 으로 계산
      created_by: 'alba-manager',
    };

    const result = await hrService.createPayroll('COMP_A', albaPayload, { hasFinanceSubscription: true });
    expect(result.id).toBeDefined();
    expect(batchCommitCalled).toBe(true);
    expect(batchSets).toHaveLength(2);

    const payrollDoc = batchSets.find((s) => s.ref.path.includes('Payrolls'));
    const journalDoc = batchSets.find((s) => s.ref.path.includes('JournalEntries'));
    expect(payrollDoc).toBeDefined();
    expect(payrollDoc.data.net_pay).toBe(1160400);

    const journal = journalDoc.data;
    expect(journal.total_amount).toBe(1200000);
    expect(journal.lines).toHaveLength(3);
    expect(journal.lines[0]).toEqual({ account_code: '801', account_name: '급여', debit: 1200000, credit: 0, memo: '급여지급 (이알바)' });
    expect(journal.lines[1]).toEqual({ account_code: '254', account_name: '예수금', debit: 0, credit: 39600, memo: '급여공제 (이알바)' });
    expect(journal.lines[2]).toEqual({ account_code: '253', account_name: '미지급금', debit: 0, credit: 1160400, memo: '급여실지급액 (이알바)' });
  });

  it('공제 > 총지급 시 400 오류 거부 및 쓰기 0회', async () => {
    const invalidPayload = {
      month: '2026-09',
      employee_name: '박초과',
      base_salary: 1000000,
      deduction: 1500000,
      created_by: 'test-admin',
    };

    await expect(hrService.createPayroll('COMP_A', invalidPayload)).rejects.toThrow(
      '공제액은 총지급액을 초과할 수 없습니다.'
    );
    expect(batchSets.length).toBe(0);
    expect(batchCommitCalled).toBe(false);
  });

  it('총지급 ≤ 0 시 400 오류 거부 및 쓰기 0회', async () => {
    const zeroGrossPayload = {
      month: '2026-09',
      employee_name: '최영원',
      base_salary: 0,
      created_by: 'test-admin',
    };

    await expect(hrService.createPayroll('COMP_A', zeroGrossPayload)).rejects.toThrow(
      '총지급액은 0보다 커야 합니다.'
    );
    expect(batchSets.length).toBe(0);
    expect(batchCommitCalled).toBe(false);
  });

  it('createPayroll 이 docId 로 create 호출', async () => {
    const payload = {
      month: '2026-09',
      employee_name: '홍길동',
      base_salary: 3000000,
      net_pay: 3000000,
      created_by: 'hr-admin',
    };

    const result = await hrService.createPayroll('COMP_A', payload, {
      docId: 'idemp-key-custom-123',
      hasFinanceSubscription: true,
    });
    expect(result.id).toBe('idemp-key-custom-123');
    expect(batchCommitCalled).toBe(true);
    expect(batchCreates).toHaveLength(1);
    expect(batchCreates[0].ref.id).toBe('idemp-key-custom-123');
    expect(batchCreates[0].data.base_salary).toBe(3000000);
    // journalRef 는 여전히 batch.set
    expect(batchSets).toHaveLength(1);
    expect(batchSets[0].ref.path).toContain('JournalEntries');
  });

  it('회계 미구독(hasFinanceSubscription: false) 시 전표 미생성 및 Payrolls 문서만 저장', async () => {
    const payload = {
      month: '2026-09',
      employee_name: '비구독직원',
      base_salary: 2500000,
      deduction: 200000,
      net_pay: 2300000,
      created_by: 'hr-admin',
    };

    const result = await hrService.createPayroll('COMP_A', payload, { hasFinanceSubscription: false });
    expect(result.id).toBeDefined();
    expect(result.journalId).toBeUndefined();
    expect(batchCommitCalled).toBe(true);
    expect(batchSets).toHaveLength(1);

    const payrollDoc = batchSets.find((s) => s.ref.path.includes('Payrolls'));
    const journalDoc = batchSets.find((s) => s.ref.path.includes('JournalEntries'));
    expect(payrollDoc).toBeDefined();
    expect(journalDoc).toBeUndefined();
    expect(payrollDoc.data.journal_entry_id).toBeUndefined();
  });
});
