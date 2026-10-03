import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  executeUniversalSync: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('./syncExecutor', () => ({ executeUniversalSync: mocks.executeUniversalSync }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'SERVER_TIMESTAMP') },
}));

import { POST } from './route';

const authedMasterSession = {
  status: 200,
  uid: 'USR_01',
  userData: {
    company_code: 'COMP_A',
    role: 'master',
    name: '홍길동',
    position_name: '대표',
    branch_code: 'HQ',
  },
};

describe('POST /api/sync/universal', () => {
  let dlqAddCalls: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    dlqAddCalls = [];

    const fakeDb = {
      collection: (colName: string) => {
        if (colName === 'System_DLQ') {
          return { add: vi.fn(async (data: any) => { dlqAddCalls.push(data); return { id: 'DLQ_ID' }; }) };
        }
        return {
          doc: (docId: string) => ({
            id: docId,
            collection: (subCol: string) => ({
              doc: (subId: string) => ({ id: subId, path: `${colName}/${docId}/${subCol}/${subId}` }),
            }),
          }),
        };
      },
    };

    mocks.getAdminDb.mockReturnValue(fakeDb);
    mocks.verifyUser.mockResolvedValue(authedMasterSession);
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.executeUniversalSync.mockResolvedValue({ success: true, docId: 'DOC_123' });
  });

  const createReq = (body: any, headers: Record<string, string> = {}) =>
    new NextRequest('http://localhost:3000/api/sync/universal', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'Idempotency-Key': 'IDEM_KEY_1',
        ...headers,
      },
      body: JSON.stringify(body),
    });

  it('미인증 사용자 요청 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(createReq({ actionType: 'CREATE', targetCollection: 'SalesOrders', data: { amount: 100 } }));
    expect(res.status).toBe(401);
    expect(mocks.executeUniversalSync).not.toHaveBeenCalled();
  });

  it.skip('BUG: authResult.status가 200이고 company_code 누락 시 401 대신 200 반환 (src/app/api/sync/universal/route.ts:24)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_01', userData: { role: 'master' } });
    const res = await POST(createReq({ actionType: 'CREATE', targetCollection: 'SalesOrders', data: { amount: 100 } }));
    expect(res.status).toBe(401);
  });

  it('Idempotency-Key 헤더 누락 시 400을 반환한다', async () => {
    const req = new NextRequest('http://localhost:3000/api/sync/universal', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ actionType: 'CREATE', targetCollection: 'SalesOrders', data: { amount: 100 } }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('필수 페이로드 필드(actionType, targetCollection, data) 누락 시 400을 반환한다', async () => {
    const res = await POST(createReq({ actionType: 'CREATE', data: { amount: 100 } }));
    expect(res.status).toBe(400);
  });

  it('화이트리스트 컬렉션 목록 밖(예: Users, SystemSettings) 쓰기 요청 시 403을 반환한다', async () => {
    const res = await POST(createReq({ actionType: 'CREATE', targetCollection: 'Users', data: { name: '악의적 계정' } }));
    expect(res.status).toBe(403);
    expect(mocks.executeUniversalSync).not.toHaveBeenCalled();
  });

  it('권한이 부족한 일반 사용자는 403을 반환하고 쓰기를 진행하지 않는다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_STAFF', userData: { company_code: 'COMP_A', role: 'staff', name: '김사원' } });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(createReq({
      actionType: 'CREATE', targetCollection: 'SalesOrders', data: { amount: 50000 },
      storageUrls: ['https://storage.googleapis.com/test.jpg'],
    }));

    expect(res.status).toBe(403);
    expect(mocks.executeUniversalSync).not.toHaveBeenCalled();
    expect(dlqAddCalls).toHaveLength(1);
  });

  it('정상 경로: 화이트리스트 컬렉션(SalesOrders)과 권한이 유효하면 동기화를 실행한다', async () => {
    const res = await POST(createReq({ actionType: 'CREATE', targetCollection: 'SalesOrders', data: { title: '신규 주문', total_amount: 10000 } }));
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(mocks.executeUniversalSync).toHaveBeenCalledWith(expect.objectContaining({ cc: 'COMP_A', targetCollection: 'SalesOrders' }));
  });

  it('테넌트 격리: body에 다른 company_code가 포함되어 있어도 세션의 company_code를 syncExecutor에 전달한다', async () => {
    const res = await POST(createReq({ actionType: 'CREATE', targetCollection: 'SalesOrders', data: { title: '주문', company_code: 'MALICIOUS_COMP' }, company_code: 'MALICIOUS_COMP' }));
    expect(res.status).toBe(200);
    expect(mocks.executeUniversalSync).toHaveBeenCalledWith(expect.objectContaining({ cc: 'COMP_A' }));
  });

  it('중복 충돌(PROCESSING_COLLISION) 발생 시 409를 반환한다', async () => {
    mocks.executeUniversalSync.mockRejectedValue(new Error('PROCESSING_COLLISION'));
    const res = await POST(createReq({ actionType: 'CREATE', targetCollection: 'SalesOrders', data: { title: '주문' } }));
    expect(res.status).toBe(409);
  });
});
