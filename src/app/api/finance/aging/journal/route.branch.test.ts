import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  isAllowedOrigin: vi.fn(() => true),
  mockCompanyDoc: { collection: vi.fn() },
  mockDb: { collection: vi.fn(), runTransaction: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/security/originGuard', () => ({ isAllowedOrigin: mocks.isAllowedOrigin }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/finance/aging/journal branch isolation', () => {
  let mockSets: any[];
  let ordersList: any[];

  const createReq = (body: any, headers?: Record<string, string>) =>
    new NextRequest('http://localhost:3000/api/finance/aging/journal', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-aging-branch-01', ...headers },
      body: JSON.stringify(body),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    mockSets = [];
    ordersList = [{ id: 'ord_1', client_name: '고객X', total_amount: 1000000, due_date: '2026-05-01' }];

    mocks.getAdminDb.mockReturnValue(mocks.mockDb);
    mocks.mockDb.collection.mockImplementation((n: string) => (n === 'Companies' ? { doc: vi.fn(() => mocks.mockCompanyDoc) } : {}));
    mocks.mockCompanyDoc.collection.mockImplementation((coll: string) => {
      if (coll === 'SalesOrders') return { get: vi.fn(async () => ({ docs: ordersList.map((o) => ({ id: o.id, data: () => o })) })) };
      if (coll === 'Collections') return { get: vi.fn(async () => ({ docs: [] })) };
      if (coll === 'FinanceLocks') return { doc: vi.fn((id: string) => ({ id, collectionName: 'FinanceLocks' })) };
      if (coll === 'JournalEntries') {
        return {
          where: vi.fn(() => ({ collectionName: 'JournalEntriesQuery', get: vi.fn(async () => ({ docs: [] })) })),
          doc: vi.fn(() => ({ id: 'entry_test_123', collectionName: 'JournalEntries' })),
        };
      }
      if (coll === 'System_Idempotency_Logs') {
        return {
          doc: vi.fn((id: string) => ({
            id,
            collectionName: 'System_Idempotency_Logs',
            get: vi.fn(async () => ({ exists: false, data: () => undefined })),
          })),
        };
      }
      return { doc: vi.fn(() => ({})) };
    });

    mocks.mockDb.runTransaction.mockImplementation(async (cb: (t: any) => Promise<any>) => {
      const tx = {
        get: vi.fn(async (ref: any) => {
          if (ref.collectionName === 'System_Idempotency_Logs' || ref.collectionName === 'FinanceLocks') {
            return { exists: false, data: () => undefined };
          }
          if (ref.collectionName === 'JournalEntriesQuery') return { docs: [] };
          return { exists: false, data: () => undefined };
        }),
        set: vi.fn((ref: any, data: any) => {
          mockSets.push({ ref, data });
        }),
      };
      return cb(tx);
    });
  });

  it('(a) 작성자 branch_uid B1 -> B1 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_b1',
      userData: { company_code: 'COMPANY_A', role: 'master', branch_uid: 'B1' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await POST(createReq({}));
    expect(res.status).toBe(200);

    const journalSet = mockSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(journalSet).toBeDefined();
    expect(journalSet.data.branch_uid).toBe('B1');
    expect(journalSet.data).toEqual({
      type: 'MANUAL',
      date: expect.any(String),
      description: '연령분석 기반 대손충당금 설정',
      total_amount: 1000000,
      lines: [
        { account_code: '835', account_name: '대손상각비', debit: 1000000, credit: 0 },
        { account_code: '109', account_name: '대손충당금', debit: 0, credit: 1000000 },
      ],
      status: 'DRAFT',
      source: 'BAD_DEBT_ALLOWANCE',
      created_by: 'user_b1',
      created_at: 'server-timestamp',
      branch_uid: 'B1',
    });
  });

  it('(b) 작성자 지점 없음 -> HQ 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_hq',
      userData: { company_code: 'COMPANY_A', role: 'master' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await POST(createReq({}));
    expect(res.status).toBe(200);

    const journalSet = mockSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(journalSet).toBeDefined();
    expect(journalSet.data.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X 위조 시도 -> 무시하고 작성자 지점 적용', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_b2',
      userData: { company_code: 'COMPANY_A', role: 'master', branch_uid: 'B2' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await POST(createReq({ branch_uid: 'X_HACK' }));
    expect(res.status).toBe(200);

    const journalSet = mockSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(journalSet.data.branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (권한 없음) -> 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_staff',
      userData: { company_code: 'COMPANY_A', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(createReq({}));
    expect(res.status).toBe(403);
    expect(mockSets).toHaveLength(0);
  });
});
