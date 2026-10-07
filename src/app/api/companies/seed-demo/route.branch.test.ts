import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  serverTimestamp: vi.fn(() => 'MOCK_SERVER_TIMESTAMP'),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: mocks.serverTimestamp },
}));

import { POST } from './route';

describe('POST /api/companies/seed-demo branch_uid recording (BR-D3)', () => {
  let batchSets: Array<{ ref: any; data: any; options?: any }>;
  let batchCommitCalled: boolean;
  let companyData: any;

  beforeEach(() => {
    vi.clearAllMocks();
    batchSets = [];
    batchCommitCalled = false;
    companyData = {};

    const fakeDb = {
      collection: (colName: string) => ({
        doc: (docId?: string) => {
          const docPath = `${colName}/${docId || 'DOC_ID'}`;
          return {
            id: docId || 'DOC_ID',
            path: docPath,
            get: vi.fn().mockImplementation(async () => ({
              exists: true,
              data: () => companyData,
            })),
            collection: (subCol: string) => ({
              doc: (subId?: string) => ({
                id: subId || 'AUTO_ID',
                path: `${docPath}/${subCol}/${subId || 'AUTO_ID'}`,
              }),
              limit: () => ({
                get: vi.fn(async () => ({ empty: true, docs: [] })),
              }),
            }),
          };
        },
      }),
      batch: () => ({
        set: vi.fn((ref: any, data: any, options?: any) => {
          batchSets.push({ ref, data, options });
        }),
        commit: vi.fn(async () => {
          batchCommitCalled = true;
        }),
      }),
    };
    mocks.getAdminDb.mockReturnValue(fakeDb);
  });

  it('(e) seed-demo SalesOrders 에는 branch_uid "공통" 이 찍힌다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { uid: 'USR_1', user_name: '관리자', role: 'admin', company_code: 'COMP_A', branch_uid: 'B1' },
    });

    const req = new NextRequest('http://localhost/api/companies/seed-demo', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(201);
    expect(batchCommitCalled).toBe(true);

    const soSets = batchSets.filter(s => s.ref?.path?.includes('SalesOrders'));
    expect(soSets.length).toBeGreaterThan(0);
    for (const so of soSets) {
      expect(so.data.branch_uid).toBe('공통');
    }
  });

  it('(f) 이미 시딩된 회사 거절(409) -> 쓰기 0', async () => {
    companyData = { demo_seeded_at: '2026-08-01' };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { uid: 'USR_1', role: 'admin', company_code: 'COMP_A' },
    });

    const req = new NextRequest('http://localhost/api/companies/seed-demo', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(409);
    expect(batchCommitCalled).toBe(false);
  });
});
