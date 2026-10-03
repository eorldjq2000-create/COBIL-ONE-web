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

const authedMasterSession = {
  status: 200,
  userData: {
    uid: 'USR_MASTER',
    user_name: '대표관리자',
    role: 'master',
    company_code: 'COMP_A',
  },
};

describe('POST /api/companies/seed-demo', () => {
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
                id: subId || `AUTO_${Math.random().toString(36).substring(7)}`,
                path: `${docPath}/${subCol}/${subId || 'AUTO'}`,
              }),
              limit: (limitCount: number) => ({
                get: vi.fn(async () => ({
                  empty: !companyData?.is_real_operational_company,
                  docs: companyData?.is_real_operational_company ? [{ id: 'mock' }] : [],
                })),
              }),
            }),
          };
        },
      }),
      batch: () => ({
        set: vi.fn((ref: any, data: any, options?: any) => {
          batchSets.push({ ref, data, options });
        }),
        commit: vi.fn().mockImplementation(async () => {
          batchCommitCalled = true;
        }),
      }),
    };

    mocks.getAdminDb.mockReturnValue(fakeDb);
    mocks.verifyUser.mockResolvedValue(authedMasterSession);
  });

  const createReq = (body = {}) =>
    new NextRequest('http://localhost:3000/api/companies/seed-demo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('미인증 사용자는 401을 반환하고 DB 쓰기가 발생하지 않는다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const res = await POST(createReq());
    expect(res.status).toBe(401);
    expect(batchCommitCalled).toBe(false);
  });

  it('verifyUser 성공 후 company_code 누락 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { uid: 'USR_01', role: 'master' },
    });

    const res = await POST(createReq());
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('Company code missing');
    expect(batchCommitCalled).toBe(false);
  });

  it('master 또는 admin이 아닌 역할(staff 등)은 403을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { uid: 'USR_STAFF', role: 'staff', company_code: 'COMP_A' },
    });

    const res = await POST(createReq());
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain('권한이 없습니다');
    expect(batchCommitCalled).toBe(false);
  });

  it('이미 데모 데이터가 시딩된 회사는 409를 반환한다', async () => {
    companyData = { demo_seeded_at: '2026-09-01T00:00:00.000Z' };

    const res = await POST(createReq());
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toContain('이미 데모 데이터가 시딩된 회사입니다');
    expect(batchCommitCalled).toBe(false);
  });

  it('BUG: 실제 운영 데이터가 존재하는 회사인지 사전 검증하는 가드가 부재하여 demo_seeded_at이 없으면 기존 데이터를 덮어쓸 위험 (src/app/api/companies/seed-demo/route.ts:38)', async () => {
    // 기대: 회사에 이미 실제 주문/품목 데이터가 존재한다면 demo_seeded_at 플래그 유무와 무관하게 덮어쓰기 방지 가드로 409를 반환해야 함.
    // 실제: route.ts 38행에서는 오직 demo_seeded_at 존재 여부만 검사하므로 실제 운영 데이터가 있어도 덮어쓰기가 진행됨.
    companyData = { is_real_operational_company: true }; // demo_seeded_at 없음

    const res = await POST(createReq());
    expect(res.status).toBe(409);
    expect(batchCommitCalled).toBe(false);
  });

  it('정상 경로: master 권한으로 최초 시딩 성공 시 201과 seededCounts를 반환한다', async () => {
    const res = await POST(createReq());

    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.seededCounts).toBeDefined();
    expect(json.seededCounts.itemsAndLots).toBeGreaterThan(0);
    expect(json.seededCounts.salesOrders).toBeGreaterThan(0);
    expect(batchCommitCalled).toBe(true);
    expect(batchSets.length).toBeGreaterThan(10);
  });

  it('테넌트 격리: body에 다른 company_code를 주입해도 세션의 company_code 경로에만 기록된다', async () => {
    const res = await POST(createReq({ company_code: 'INJECTED_OTHER_COMP' }));

    expect(res.status).toBe(201);
    expect(batchCommitCalled).toBe(true);
    for (const op of batchSets) {
      expect(op.ref.path).toContain('Companies/COMP_A');
      expect(op.ref.path).not.toContain('INJECTED_OTHER_COMP');
    }
  });
});
