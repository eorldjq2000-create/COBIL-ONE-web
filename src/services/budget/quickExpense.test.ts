import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processQuickExpense } from './quickExpense';
import { createApprovalRequest } from '@/services/approval/approvalCreation';
import { toKstYearMonth } from '@/lib/kst';

vi.mock('@/services/approval/approvalCreation', () => ({
  createApprovalRequest: vi.fn().mockResolvedValue({ id: 'appr-quick-1', budget_check: { level: 'NONE' } }),
}));
vi.mock('@/services/budget/expenseBudgetGate', () => ({
  notifyBudgetCrossing: vi.fn().mockResolvedValue(undefined),
}));

describe('quickExpense', () => {
  let mockDb: any, txOps: string[], txWrites: any[], counterData: Record<string, any>, idLogData: Record<string, any>, policyData: any, deletedKeys: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.R2_PUBLIC_DOMAIN;
    delete process.env.NEXT_PUBLIC_R2_PUBLIC_URL;
    txOps = []; txWrites = []; counterData = {}; idLogData = {}; deletedKeys = [];
    policyData = { single_max: 50000, monthly_max: 300000 };

    mockDb = {
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId?: string) => ({
          path: `Companies/COMP_A/${colName}/${docId || 'id'}`,
          collection: vi.fn((subCol: string) => ({
            doc: vi.fn((subId?: string) => ({
              id: subId || 'sub-id', path: `Companies/COMP_A/${subCol}/${subId || 'sub-id'}`,
              get: vi.fn().mockResolvedValue(subCol === 'Settings' ? { exists: true, data: () => ({ quick_expense: policyData }) } : { exists: false, data: () => ({}) }),
              update: vi.fn(async (data: any) => { idLogData[subId || 'sub-id'] = { ...(idLogData[subId || 'sub-id'] || {}), ...data }; }),
              delete: vi.fn(async () => { deletedKeys.push(subId || 'sub-id'); delete idLogData[subId || 'sub-id']; }),
            })),
            get: vi.fn().mockResolvedValue({ docs: [{ id: 'dept-1' }] }),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: any) => {
        const perTxWrites: any[] = [];
        const perTx = {
          get: vi.fn(async (ref: any) => {
            if (perTxWrites.length > 0) throw new Error('Transaction rule violation: GET after WRITE');
            txOps.push(`GET:${ref.path}`);
            if (ref.path.includes('System_Idempotency_Logs')) return { exists: !!idLogData[ref.path.split('/').pop()!], data: () => idLogData[ref.path.split('/').pop()!] };
            if (ref.path.includes('QuickExpenseCounters')) return { exists: !!counterData[ref.path.split('/').pop()!], data: () => counterData[ref.path.split('/').pop()!] };
            return { exists: false, data: () => ({}) };
          }),
          set: vi.fn((ref: any, data: any) => {
            txOps.push(`SET:${ref.path}`); txWrites.push({ ref, data }); perTxWrites.push({ ref, data });
            if (ref.path.includes('System_Idempotency_Logs')) idLogData[ref.path.split('/').pop()!] = { ...(idLogData[ref.path.split('/').pop()!] || {}), ...data };
          }),
          update: vi.fn((ref: any, data: any) => {
            txOps.push(`UPDATE:${ref.path}`); txWrites.push({ ref, data }); perTxWrites.push({ ref, data });
            if (ref.path.includes('System_Idempotency_Logs')) idLogData[ref.path.split('/').pop()!] = { ...(idLogData[ref.path.split('/').pop()!] || {}), ...data };
          }),
        };
        return cb(perTx);
      }),
    };
  });

  const baseInput = {
    idempotency_key: '550e8400-e29b-41d4-a716-446655440001',
    amount: 40000, memo: '택시비', receipt_url: 'https://assets.cobil.kr/uploads/COMP_A/receipt.jpg', account_code: '848',
  };

  it('S5-1: 4만 원(누적 0) → 바로 등록(DIRECT), 전표 1건, 지출 1건, 카운터 4만 기록', async () => {
    const res = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, baseInput);
    expect(res.mode).toBe('DIRECT');
    expect(res.expense_id).toBeDefined();
    expect(res.journal_id).toBeDefined();
    expect(txWrites.some(w => w.ref.path.includes('Expenses'))).toBe(true);
    expect(txWrites.some(w => w.ref.path.includes('JournalEntries'))).toBe(true);
  });

  it('S5-2: 건당 5만 초과(6만) → APPROVAL, PENDING 멱등 기록 후 기안 생성 및 DONE 갱신', async () => {
    const res = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, amount: 60000 });
    expect(res.mode).toBe('APPROVAL');
    expect(txWrites).toHaveLength(1);
    expect(txWrites[0].ref.path).toContain('System_Idempotency_Logs');
    expect(createApprovalRequest).toHaveBeenCalledWith('COMP_A', expect.objectContaining({ amount: 60000, doc_type: '지출결의서' }), 'u1', { alreadySpent: true });
    expect(idLogData[`quick-${baseInput.idempotency_key}`]?.status).toBe('DONE');
  });

  it('S5-3: 월 누계 초과(30만 초과) → APPROVAL 전환 및 PENDING 기록', async () => {
    counterData[`u1_${toKstYearMonth()}`] = { total: 280000 };
    const res = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, amount: 30000 });
    expect(res.mode).toBe('APPROVAL');
    expect(txWrites).toHaveLength(1);
  });

  it('경계값: 5만 원, 누적 정확히 30만 원이면 DIRECT', async () => {
    counterData[`u1_${toKstYearMonth()}`] = { total: 250000 };
    const res = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, amount: 50000 });
    expect(res.mode).toBe('DIRECT');
    expect(txWrites.some(w => w.ref.path.includes('JournalEntries'))).toBe(true);
  });

  it('기준 0(single_max=0) 설정 시 모든 건이 결재 전환(APPROVAL)', async () => {
    policyData = { single_max: 0, monthly_max: 0 };
    const res = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, amount: 10000 });
    expect(res.mode).toBe('APPROVAL');
    expect(txWrites).toHaveLength(1);
  });

  it('영수증 주소 검증 실패 시 400 RECEIPT_INVALID', async () => {
    await expect(processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, receipt_url: 'https://assets.cobil.kr/uploads/OTHER/r.jpg' }))
      .rejects.toMatchObject({ status: 400, code: 'RECEIPT_INVALID' });
  });

  it('외부 도메인 영수증 거부 시 400 RECEIPT_INVALID, 쓰기 0회', async () => {
    await expect(processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, receipt_url: 'https://external-site.com/r.jpg' }))
      .rejects.toMatchObject({ status: 400, code: 'RECEIPT_INVALID' });
    expect(txWrites).toHaveLength(0);
  });

  it('미래 사용일이면 400 INVALID_DATE, 쓰기 0회', async () => {
    await expect(processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, date: '2099-01-01' }))
      .rejects.toMatchObject({ status: 400, code: 'INVALID_DATE' });
    expect(txWrites).toHaveLength(0);
  });

  it('같은 키 두 번(APPROVAL) → createApprovalRequest 1회 호출 및 duplicate 반환', async () => {
    const res1 = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, amount: 60000 });
    expect(res1.mode).toBe('APPROVAL');
    expect(createApprovalRequest).toHaveBeenCalledTimes(1);

    const res2 = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, amount: 60000 });
    expect(res2.duplicate).toBe(true);
    expect(res2.approval_id).toBe('appr-quick-1');
    expect(createApprovalRequest).toHaveBeenCalledTimes(1);
  });

  it('같은 키 두 번 DIRECT → duplicate true·두 번째 쓰기 0회', async () => {
    const res1 = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, baseInput);
    expect(res1.mode).toBe('DIRECT');
    const wCount = txWrites.length;
    const res2 = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, baseInput);
    expect(res2.duplicate).toBe(true);
    expect(txWrites.length).toBe(wCount);
  });

  it('PENDING 1분 전 → 409·0회', async () => {
    idLogData[`quick-${baseInput.idempotency_key}`] = { mode: 'APPROVAL', status: 'PENDING', created_at: new Date(Date.now() - 60 * 1000) };
    await expect(processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, amount: 60000 }))
      .rejects.toMatchObject({ status: 409, code: 'QUICK_EXPENSE_IN_PROGRESS' });
    expect(createApprovalRequest).not.toHaveBeenCalled();
    expect(txWrites).toHaveLength(0);
  });

  it('PENDING 6분 전 → 이어받아 createApprovalRequest 1회·DONE', async () => {
    idLogData[`quick-${baseInput.idempotency_key}`] = { mode: 'APPROVAL', status: 'PENDING', created_at: new Date(Date.now() - 6 * 60 * 1000) };
    const res = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, amount: 60000 });
    expect(res.mode).toBe('APPROVAL');
    expect(createApprovalRequest).toHaveBeenCalledTimes(1);
    expect(idLogData[`quick-${baseInput.idempotency_key}`]?.status).toBe('DONE');
  });

  it('결재 생성 실패 시 멱등 기록 삭제 후 에러 재throw', async () => {
    (createApprovalRequest as any).mockRejectedValueOnce(new Error('기안 생성 외부 장애'));
    await expect(processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, amount: 60000 }))
      .rejects.toThrow('기안 생성 외부 장애');
    expect(deletedKeys).toContain(`quick-${baseInput.idempotency_key}`);
    expect(idLogData[`quick-${baseInput.idempotency_key}`]).toBeUndefined();
  });

  it('결재 생성 성공 뒤 update 실패 → delete 0회', async () => {
    let callCount = 0;
    mockDb.collection = vi.fn((colName: string) => ({
      doc: vi.fn((docId?: string) => ({
        path: `Companies/COMP_A/${colName}/${docId || 'id'}`,
        collection: vi.fn((subCol: string) => ({
          doc: vi.fn((subId?: string) => ({
            id: subId || 'sub-id', path: `Companies/COMP_A/${subCol}/${subId || 'sub-id'}`,
            get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
            update: vi.fn(async () => { callCount++; throw new Error('update fail'); }),
            delete: vi.fn(async () => { deletedKeys.push(subId || 'sub-id'); }),
          })),
          get: vi.fn().mockResolvedValue({ docs: [{ id: 'dept-1' }] }),
        })),
      })),
    }));
    await expect(processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, amount: 60000 })).rejects.toThrow('update fail');
    expect(callCount).toBe(2);
    expect(deletedKeys).toHaveLength(0);
  });

  it('R2 도메인: 두 변수가 서로 다를 때 둘 다 통과 / 끝 / 붙은 값 통과', async () => {
    process.env.R2_PUBLIC_DOMAIN = 'https://r2-primary.cobil.kr/';
    process.env.NEXT_PUBLIC_R2_PUBLIC_URL = 'https://r2-fallback.cobil.kr';
    const res1 = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, receipt_url: 'https://r2-primary.cobil.kr/uploads/COMP_A/r1.jpg' });
    expect(res1.mode).toBe('DIRECT');
    const res2 = await processQuickExpense(mockDb, 'COMP_A', 'u1', { dept_ids: ['dept-1'] }, { ...baseInput, receipt_url: 'https://r2-fallback.cobil.kr/uploads/COMP_A/r2.jpg' });
    expect(res2.mode).toBe('DIRECT');
  });
});
