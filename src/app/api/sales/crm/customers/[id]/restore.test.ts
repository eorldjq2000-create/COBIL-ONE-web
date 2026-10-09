import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const deleteSentinel = { _method: 'FieldValue.delete' };
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { delete: vi.fn(() => deleteSentinel) },
}));

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), checkModuleEntitlement: vi.fn(),
}));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));

let mockStore: Record<string, any>;
let updateCount = 0;
let lastUpdatePayload: any = null;

const mockDb = {
  collection: (colPath: string) => ({
    doc: (docId = 'auto_id') => {
      const p = `${colPath}/${docId}`;
      return {
        id: docId, path: p,
        collection: (subCol: string) => mockDb.collection(`${p}/${subCol}`),
        get: async () => ({ id: docId, exists: p in mockStore, data: () => mockStore[p] }),
        update: async (data: any) => {
          updateCount++; lastUpdatePayload = data;
          if (!(p in mockStore)) throw new Error('Document does not exist');
          mockStore[p] = { ...mockStore[p], ...data };
        },
      };
    },
    orderBy: () => ({
      limit: () => ({
        get: async () => ({
          docs: Object.keys(mockStore).filter((k) => k.startsWith(`${colPath}/`))
            .map((k) => ({ id: k.split('/').pop()!, data: () => mockStore[k] })),
        }),
      }),
    }),
  }),
};
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { GET } from '../route';
import { POST } from './route';

const adminUser = {
  status: 200, uid: 'USR_ADMIN_01',
  userData: { company_code: 'COMP_A', role: 'admin', user_name: '관리자', uid: 'USR_ADMIN_01' },
};
const staffUser = {
  status: 200, uid: 'USR_STAFF_01',
  userData: { company_code: 'COMP_A', role: 'sales_rep', user_name: '영업사원', uid: 'USR_STAFF_01' },
};

describe('CRM Customer Restore & Deleted List API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = {};
    updateCount = 0;
    lastUpdatePayload = null;
    mocks.verifyUser.mockResolvedValue(adminUser);
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
  });

  it('1. 관리자 복구 200 + update 1회·필드 확인', async () => {
    mockStore['Companies/COMP_A/crm_customers/c_del'] = {
      customer_name: '삭제고객', is_deleted: true, deleted_at: '2026-10-01T00:00:00Z', deleted_by: 'old_uid',
    };
    const res = await POST(
      new NextRequest('http://localhost/api/sales/crm/customers/c_del?action=restore', { method: 'POST' }),
      { params: Promise.resolve({ id: 'c_del' }) }
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(updateCount).toBe(1);
    expect(lastUpdatePayload).toMatchObject({
      is_deleted: false, deleted_at: deleteSentinel, deleted_by: deleteSentinel,
      restored_by: 'USR_ADMIN_01', updated_by: 'USR_ADMIN_01',
    });
    expect(typeof lastUpdatePayload.restored_at).toBe('string');
    expect(typeof lastUpdatePayload.updated_at).toBe('string');
  });

  it('2. 일반 직원 403 + update 0회', async () => {
    mocks.verifyUser.mockResolvedValue(staffUser);
    mockStore['Companies/COMP_A/crm_customers/c_del'] = { customer_name: '삭제고객', is_deleted: true };
    const res = await POST(
      new NextRequest('http://localhost/api/sales/crm/customers/c_del?action=restore', { method: 'POST' }),
      { params: Promise.resolve({ id: 'c_del' }) }
    );
    expect(res.status).toBe(403);
    expect(updateCount).toBe(0);
  });

  it('3. 삭제 안 된 건 409 + update 0회', async () => {
    mockStore['Companies/COMP_A/crm_customers/c_active'] = { customer_name: '활성고객', is_deleted: false };
    const res = await POST(
      new NextRequest('http://localhost/api/sales/crm/customers/c_active?action=restore', { method: 'POST' }),
      { params: Promise.resolve({ id: 'c_active' }) }
    );
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toBe('숨긴 고객사가 아닙니다.');
    expect(updateCount).toBe(0);
  });

  it('4. 없는 문서 404', async () => {
    const res = await POST(
      new NextRequest('http://localhost/api/sales/crm/customers/c_none?action=restore', { method: 'POST' }),
      { params: Promise.resolve({ id: 'c_none' }) }
    );
    expect(res.status).toBe(404);
    expect(updateCount).toBe(0);
  });

  it('5. action 없음 400', async () => {
    mockStore['Companies/COMP_A/crm_customers/c_del'] = { customer_name: '삭제고객', is_deleted: true };
    const res = await POST(
      new NextRequest('http://localhost/api/sales/crm/customers/c_del', { method: 'POST' }),
      { params: Promise.resolve({ id: 'c_del' }) }
    );
    expect(res.status).toBe(400);
    expect(updateCount).toBe(0);
  });

  it('6. 목록 deleted=1 관리자 → 삭제된 것만', async () => {
    mockStore['Companies/COMP_A/crm_customers/c_del'] = { customer_name: '삭제고객', is_deleted: true, created_at: '2026-10-02' };
    mockStore['Companies/COMP_A/crm_customers/c_act'] = { customer_name: '활성고객', is_deleted: false, created_at: '2026-10-01' };
    const res = await GET(new NextRequest('http://localhost/api/sales/crm/customers?deleted=1'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.customers).toHaveLength(1);
    expect(json.customers[0].customer_name).toBe('삭제고객');
  });

  it('7. 일반 직원 deleted=1 → 403', async () => {
    mocks.verifyUser.mockResolvedValue(staffUser);
    const res = await GET(new NextRequest('http://localhost/api/sales/crm/customers?deleted=1'));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('관리자만 숨긴 고객사를 볼 수 있습니다.');
  });

  it('8. 파라미터 없으면 삭제 제외 (기존 동작)', async () => {
    mockStore['Companies/COMP_A/crm_customers/c_del'] = { customer_name: '삭제고객', is_deleted: true, created_at: '2026-10-02' };
    mockStore['Companies/COMP_A/crm_customers/c_act'] = { customer_name: '활성고객', is_deleted: false, created_at: '2026-10-01' };
    const res = await GET(new NextRequest('http://localhost/api/sales/crm/customers'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.customers).toHaveLength(1);
    expect(json.customers[0].customer_name).toBe('활성고객');
  });
});
