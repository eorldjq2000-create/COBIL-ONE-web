import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

const createReq = (body: any, headers?: Record<string, string>) =>
  new NextRequest('http://localhost:3000/api/finance/journal-entries', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'key-branch-je-1', ...headers },
    body: JSON.stringify(body),
  });

describe('journal-entries branch isolation', () => {
  let mockTxSets: any[];
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTxSets = [];
    mocks.checkWritePermission.mockResolvedValue(true);

    mockDb = {
      collection: vi.fn((colName: string) => {
        if (colName === 'Companies') {
          return {
            doc: vi.fn(() => ({
              collection: vi.fn((sub: string) => ({
                doc: vi.fn((docId?: string) => ({
                  id: docId || 'mock_entry_id',
                  collectionName: sub,
                })),
              })),
            })),
          };
        }
        return { doc: vi.fn() };
      }),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => {
        const tx = {
          get: vi.fn().mockResolvedValue({ exists: false, data: () => undefined }),
          set: vi.fn((ref: any, data: any) => {
            mockTxSets.push({ ref, data });
          }),
        };
        return cb(tx);
      }),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  const validPayload = {
    date: '2026-10-08',
    total_amount: 100000,
    type: 'MANUAL',
    description: '테스트 전표',
    lines: [
      { account_code: '101', account_name: '현금', debit: 100000, credit: 0 },
      { account_code: '253', account_name: '미지급금', debit: 0, credit: 100000 },
    ],
  };

  it('(a) 작성자 branch_uid B1 -> JournalEntries에 B1 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_b1',
      userData: { company_code: 'COMP_A', role: 'admin', branch_uid: 'B1' },
    });

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(200);

    const jeSet = mockTxSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(jeSet).toBeDefined();
    expect(jeSet.data.branch_uid).toBe('B1');
    expect(jeSet.data).toEqual({
      ...validPayload,
      status: 'POSTED',
      created_at: 'server-timestamp',
      created_by: 'user_b1',
      creator_name: '관리자',
      branch_uid: 'B1',
    });
  });

  it('(b) 작성자 지점 없음 -> HQ 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_hq',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(200);

    const jeSet = mockTxSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(jeSet).toBeDefined();
    expect(jeSet.data.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X 위조 시도 -> 무시', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_b2',
      userData: { company_code: 'COMP_A', role: 'admin', branch_uid: 'B2' },
    });

    const res = await POST(createReq({ ...validPayload, branch_uid: 'X_HACK' }));
    expect(res.status).toBe(200);

    const jeSet = mockTxSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(jeSet.data.branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (권한 없음) -> 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_noperm',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(createReq(validPayload));
    expect(res.status).toBe(403);
    expect(mockTxSets).toHaveLength(0);
  });
});
