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
  uid: 'USR_MASTER',
  userData: {
    company_code: 'COMP_A',
    role: 'master',
    name: '대표자',
    position_name: '대표',
    branch_code: 'HQ',
  },
};

const authedWarehouseUserSession = {
  status: 200,
  uid: 'USR_WH',
  userData: {
    company_code: 'COMP_A',
    role: 'staff',
    name: '창고관리자',
    position_name: '과장',
    branch_code: 'HQ',
  },
};

describe('SEC6: Universal Sync Inventory_Transactions 쓰기 차단', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    const fakeDb = {
      collection: (colName: string) => {
        if (colName === 'System_DLQ') {
          return { add: vi.fn(async () => ({ id: 'DLQ_ID' })) };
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
    mocks.verifyUser.mockResolvedValue(authedWarehouseUserSession);
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.executeUniversalSync.mockResolvedValue({ success: true, docId: 'DOC_123' });
  });

  const createReq = (body: Record<string, unknown>) =>
    new NextRequest('http://localhost:3000/api/sync/universal', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'Idempotency-Key': 'IDEM_KEY_SEC6',
      },
      body: JSON.stringify(body),
    });

  const actions = ['CREATE', 'UPDATE', 'SET', 'DELETE'] as const;

  actions.forEach((actionType) => {
    it(`actionType ${actionType}: Inventory_Transactions 요청 시 403 반환 및 executeUniversalSync 0회 호출`, async () => {
      const res = await POST(
        createReq({
          actionType,
          targetCollection: 'Inventory_Transactions',
          docId: 'TX_001',
          data: { item_id: 'ITEM_1', quantity: 10, type: 'IN' },
        })
      );

      expect(res.status).toBe(403);
      const json = await res.json();
      expect(json.error).toBe('Permission Denied: Collection Inventory_Transactions is not allowed for universal sync');
      expect(mocks.executeUniversalSync).toHaveBeenCalledTimes(0);
    });
  });

  it('master 권한 사용자도 Inventory_Transactions 요청 시 동일하게 403 거부 및 sync 미호출', async () => {
    mocks.verifyUser.mockResolvedValue(authedMasterSession);

    const res = await POST(
      createReq({
        actionType: 'CREATE',
        targetCollection: 'Inventory_Transactions',
        docId: 'TX_MASTER',
        data: { item_id: 'ITEM_2', quantity: 999, type: 'ADJUST' },
      })
    );

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('Permission Denied: Collection Inventory_Transactions is not allowed for universal sync');
    expect(mocks.executeUniversalSync).toHaveBeenCalledTimes(0);
  });

  it('회귀 확인: Clients 컬렉션은 기존처럼 허용 경로(200)로 정상 진행', async () => {
    const res = await POST(
      createReq({
        actionType: 'CREATE',
        targetCollection: 'Clients',
        data: { client_name: '정상 거래처', business_number: '123-45-67890' },
      })
    );

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(mocks.executeUniversalSync).toHaveBeenCalledTimes(1);
    expect(mocks.executeUniversalSync).toHaveBeenCalledWith(
      expect.objectContaining({
        cc: 'COMP_A',
        targetCollection: 'Clients',
      })
    );
  });
});
