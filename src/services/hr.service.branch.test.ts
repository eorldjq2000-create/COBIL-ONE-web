import { describe, it, expect, vi, beforeEach } from 'vitest';
import { hrService } from './hr.service';

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

describe('hrService branch_uid 격리 (BR-D2)', () => {
  let mockDb: any;
  let batchSets: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    batchSets = [];
    const mockBatch = {
      set: vi.fn((ref: any, data: any) => { batchSets.push({ ref, data }); }),
      create: vi.fn((ref: any, data: any) => { batchSets.push({ ref, data }); }),
      commit: vi.fn(async () => {}),
    };

    mockDb = {
      collection: vi.fn((col: string) => {
        if (col === 'Users') {
          return {
            doc: vi.fn((uid: string) => ({
              get: vi.fn().mockResolvedValue(
                uid === 'u-b1'
                  ? { exists: true, data: () => ({ branch_uid: 'B1' }) }
                  : { exists: false, data: () => ({}) }
              ),
            })),
          };
        }
        return {
          doc: vi.fn((docId?: string) => ({
            collection: vi.fn((subCol: string) => ({
              doc: vi.fn((subId?: string) => ({
                id: subId || `mock-${subCol}-id`,
                path: `Companies/${docId}/${subCol}/${subId || `mock-${subCol}-id`}`,
              })),
            })),
          })),
        };
      }),
      batch: vi.fn(() => mockBatch),
    };

    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  const basePayload = {
    month: '2026-10',
    employee_name: '홍길동',
    base_salary: 3000000,
    deduction: 300000,
    net_pay: 2700000,
    created_by: 'u-b1',
  };

  it('(d) 원천 급여 문서 branch_uid B1 → JournalEntries.branch_uid B1', async () => {
    const payload = { ...basePayload, branch_uid: 'B1' };
    await hrService.createPayroll('COMP_A', payload, { hasFinanceSubscription: true });
    const journalDoc = batchSets.find((s) => s.ref.path.includes('JournalEntries'));
    expect(journalDoc).toBeDefined();
    expect(journalDoc.data.branch_uid).toBe('B1');
  });

  it('(b) 급여 문서 및 작성자 지점 없음 → HQ', async () => {
    const payload = { ...basePayload, created_by: 'u-nohq' };
    await hrService.createPayroll('COMP_A', payload, { hasFinanceSubscription: true });
    const journalDoc = batchSets.find((s) => s.ref.path.includes('JournalEntries'));
    expect(journalDoc).toBeDefined();
    expect(journalDoc.data.branch_uid).toBe('HQ');
  });

  it('(f) 총지급 0 등 유효성 실패 시 쓰기 0', async () => {
    const invalidPayload = { ...basePayload, base_salary: 0, net_pay: 0 };
    await expect(hrService.createPayroll('COMP_A', invalidPayload, { hasFinanceSubscription: true })).rejects.toThrow();
    expect(batchSets).toHaveLength(0);
  });

  it('필드 보존 확인: 맨 끝에 branch_uid 위치', async () => {
    const payload = { ...basePayload, branch_uid: 'B1' };
    await hrService.createPayroll('COMP_A', payload, { hasFinanceSubscription: true });
    const journalDoc = batchSets.find((s) => s.ref.path.includes('JournalEntries'));
    expect(journalDoc.data).toMatchObject({
      type: 'MANUAL',
      total_amount: 3000000,
      source: 'PAYROLL',
      branch_uid: 'B1',
    });
    const keys = Object.keys(journalDoc.data);
    expect(keys[keys.length - 1]).toBe('branch_uid');
  });
});
