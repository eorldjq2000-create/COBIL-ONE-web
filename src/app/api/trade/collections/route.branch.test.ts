import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), checkWritePermission: vi.fn(), checkModuleEntitlement: vi.fn(),
  mockDb: { collection: vi.fn(), runTransaction: vi.fn() }, mockCompanyDoc: { collection: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => mocks.mockDb) }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') } }));

import { POST } from './route';

describe('POST /api/trade/collections branch_uid (BR-D4)', () => {
  let txSets: any[];
  let existingReceivable: any;

  const createReq = (payload: any) =>
    new NextRequest('http://localhost:3000/api/trade/collections', {
      method: 'POST',
      body: JSON.stringify({ payload }),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false });
    txSets = [];
    existingReceivable = null;
    mocks.checkWritePermission.mockResolvedValue(true);

    mocks.mockDb.collection.mockImplementation((n: string) =>
      n === 'Companies' ? { doc: vi.fn(() => mocks.mockCompanyDoc) } : {}
    );
    mocks.mockCompanyDoc.collection.mockImplementation((c: string) => ({
      doc: vi.fn((id?: string) => ({ id: id || `${c}_doc_123`, collectionName: c })),
    }));
    mocks.mockDb.runTransaction.mockImplementation(async (cb: (t: any) => Promise<any>) => {
      return cb({
        get: vi.fn(async (ref: any) => {
          return ref.collectionName === 'clientReceivables' && existingReceivable
            ? { exists: true, data: () => existingReceivable }
            : { exists: false, data: () => undefined };
        }),
        set: vi.fn((ref: any, data: any) => { txSets.push({ ref, data }); }),
      });
    });
  });

  it('(a) 작성자 branch_uid B1 (채권 없음) → branch_uid B1', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_1',
      userData: { company_code: 'COMP_001', role: 'member', rank: '과장', branch_uid: 'B1' },
    });
    const res = await POST(createReq({ client: 'Acme Corp', amount: 1000000 }));
    expect(res.status).toBe(200);

    const colSet = txSets.find(s => s.ref.collectionName === 'Collections');
    expect(colSet).toBeDefined();
    expect(colSet.data.branch_uid).toBe('B1');
  });

  it('(b) 작성자 지점 없음 → HQ', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_2',
      userData: { company_code: 'COMP_001', role: 'member', rank: '과장' },
    });
    const res = await POST(createReq({ client: 'Acme Corp', amount: 1000000 }));
    expect(res.status).toBe(200);

    const colSet = txSets.find(s => s.ref.collectionName === 'Collections');
    expect(colSet).toBeDefined();
    expect(colSet.data.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X → 무시되고 서버 값 반영', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_3',
      userData: { company_code: 'COMP_001', role: 'member', rank: '과장', branch_uid: 'B1' },
    });
    const res = await POST(createReq({ client: 'Acme Corp', amount: 1000000, branch_uid: 'X' }));
    expect(res.status).toBe(200);

    const colSet = txSets.find(s => s.ref.collectionName === 'Collections');
    expect(colSet).toBeDefined();
    expect(colSet.data.branch_uid).toBe('B1');
  });

  it('(d) 원천 있는 파생 → 원천 채권의 branch_uid B2', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_4',
      userData: { company_code: 'COMP_001', role: 'member', rank: '과장', branch_uid: 'B1' },
    });
    existingReceivable = { remaining_amount: 2000000, client: 'Acme Corp', branch_uid: 'B2' };

    const res = await POST(createReq({ receivable_id: 'REC_123', client: 'Acme Corp', amount: 1000000 }));
    expect(res.status).toBe(200);

    const colSet = txSets.find(s => s.ref.collectionName === 'Collections');
    expect(colSet).toBeDefined();
    expect(colSet.data.branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (권한 없음) → 403 및 쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_5',
      userData: { company_code: 'COMP_001', role: 'member', rank: '사원', branch_uid: 'B1' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(createReq({ client: 'Acme Corp', amount: 1000000 }));
    expect(res.status).toBe(403);
    expect(txSets).toHaveLength(0);
  });
});
