import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  generateDocNumber: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));

let mockStore: Record<string, any>;
let writeCount = 0;

const mockDb = {
  collection: (colPath: string) => ({
    doc: (docId = 'auto_id_1') => {
      const p = `${colPath}/${docId}`;
      return {
        id: docId,
        path: p,
        collection: (subCol: string) => mockDb.collection(`${p}/${subCol}`),
        get: async () => ({ id: docId, exists: p in mockStore, data: () => mockStore[p] }),
        set: async (data: any, options?: { merge?: boolean }) => {
          writeCount++;
          mockStore[p] = options?.merge && mockStore[p] ? { ...mockStore[p], ...data } : { ...data };
        },
        update: async (data: any) => {
          writeCount++;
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
  runTransaction: async (cb: any) => cb({ get: async () => ({ exists: false }), set: vi.fn() }),
};

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { GET, POST } from './route';
import { PATCH, DELETE } from './[id]/route';

const authedUser = {
  status: 200,
  uid: 'USR_SALES_01',
  userData: { company_code: 'COMP_A', role: 'sales_rep', user_name: '영업담당', uid: 'USR_SALES_01' },
};

describe('CRM Customers CRUD Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = {};
    writeCount = 0;
    mocks.verifyUser.mockResolvedValue(authedUser);
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.generateDocNumber.mockResolvedValue('CU-202610-00001');
  });

  it('POST: 정본·옛 이름 동시 저장 및 customer_code 채번', async () => {
    const res = await POST(new NextRequest('http://localhost/api/sales/crm/customers', {
      method: 'POST',
      body: JSON.stringify({ customer_name: '원더상사', contact_person: '홍길동', customer_grade: 'A' }),
    }));
    expect(res.status).toBe(201);
    expect(writeCount).toBe(1);
    const json = await res.json();
    expect(json.customer.customer_name).toBe('원더상사');
    expect(json.customer.company_name).toBe('원더상사');
    expect(json.customer.contact_person).toBe('홍길동');
    expect(json.customer.contact_name).toBe('홍길동');
    expect(json.customer.customer_code).toBe('CU-202610-00001');
  });

  it('POST: zod 검증 실패 시 400 반환 및 쓰기 0건 (이름 빈 값, 이메일 형식, 등급 E)', async () => {
    const r1 = await POST(new NextRequest('http://localhost/api/sales/crm/customers', {
      method: 'POST', body: JSON.stringify({ customer_name: '' }),
    }));
    expect(r1.status).toBe(400);

    const r2 = await POST(new NextRequest('http://localhost/api/sales/crm/customers', {
      method: 'POST', body: JSON.stringify({ customer_name: '테스트', contact_email: 'invalid-email' }),
    }));
    expect(r2.status).toBe(400);

    const r3 = await POST(new NextRequest('http://localhost/api/sales/crm/customers', {
      method: 'POST', body: JSON.stringify({ customer_name: '테스트', customer_grade: 'E' }),
    }));
    expect(r3.status).toBe(400);
    expect(writeCount).toBe(0);
  });

  it('POST: 본문의 credit_limit 무시', async () => {
    const res = await POST(new NextRequest('http://localhost/api/sales/crm/customers', {
      method: 'POST',
      body: JSON.stringify({ customer_name: '신용한도무시', credit_limit: 99999999, ar_balance: 55555 }),
    }));
    expect(res.status).toBe(201);
    const saved = Object.values(mockStore)[0];
    expect(saved.credit_limit).toBeUndefined();
    expect(saved.ar_balance).toBeUndefined();
  });

  it('GET: is_deleted 제외 및 옛 필드만 있는 문서 정규화', async () => {
    mockStore['Companies/COMP_A/crm_customers/c_del'] = {
      customer_name: '삭제고객', is_deleted: true, created_at: '2026-10-01',
    };
    mockStore['Companies/COMP_A/crm_customers/c_legacy'] = {
      company_name: '레거시상사', contact_name: '이부장', grade: 'B', customer_number: 'CU-LEGACY-01', created_at: '2026-10-02',
    };

    const res = await GET(new NextRequest('http://localhost/api/sales/crm/customers'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.customers).toHaveLength(1);
    const item = json.customers[0];
    expect(item.customer_name).toBe('레거시상사');
    expect(item.contact_person).toBe('이부장');
    expect(item.customer_grade).toBe('B');
    expect(item.customer_code).toBe('CU-LEGACY-01');
  });

  it('PATCH: 부분 수정 및 customer_code 변경 시도 무시, 권한 없음 403 쓰기 0, 없는 문서 404', async () => {
    mockStore['Companies/COMP_A/crm_customers/c_target'] = {
      customer_name: '기존사', company_name: '기존사', customer_code: 'CU-ORIG-01', status: 'ACTIVE',
    };

    const patchRes = await PATCH(
      new NextRequest('http://localhost/api/sales/crm/customers/c_target', {
        method: 'PATCH', body: JSON.stringify({ customer_name: '수정사', customer_code: 'CU-HACKED-99' }),
      }),
      { params: Promise.resolve({ id: 'c_target' }) }
    );
    expect(patchRes.status).toBe(200);
    expect(mockStore['Companies/COMP_A/crm_customers/c_target'].customer_name).toBe('수정사');
    expect(mockStore['Companies/COMP_A/crm_customers/c_target'].company_name).toBe('수정사');
    expect(mockStore['Companies/COMP_A/crm_customers/c_target'].customer_code).toBe('CU-ORIG-01');

    mocks.verifyUser.mockResolvedValueOnce({
      status: 200, uid: 'USR_VIEWER',
      userData: { company_code: 'COMP_A', role: 'viewer', permissions: { canWriteSales: false } },
    });
    const writeCountBefore = writeCount;
    const forbiddenRes = await PATCH(
      new NextRequest('http://localhost/api/sales/crm/customers/c_target', {
        method: 'PATCH', body: JSON.stringify({ customer_name: '권한없는수정' }),
      }),
      { params: Promise.resolve({ id: 'c_target' }) }
    );
    expect(forbiddenRes.status).toBe(403);
    expect(writeCount).toBe(writeCountBefore);

    const notFoundRes = await PATCH(
      new NextRequest('http://localhost/api/sales/crm/customers/none', {
        method: 'PATCH', body: JSON.stringify({ customer_name: '없음' }),
      }),
      { params: Promise.resolve({ id: 'none' }) }
    );
    expect(notFoundRes.status).toBe(404);
  });

  it('DELETE: 소프트 삭제 및 두 번째 호출 시 404', async () => {
    mockStore['Companies/COMP_A/crm_customers/c_del_target'] = {
      customer_name: '삭제대상사', is_deleted: false,
    };

    const del1 = await DELETE(
      new NextRequest('http://localhost/api/sales/crm/customers/c_del_target', { method: 'DELETE' }),
      { params: Promise.resolve({ id: 'c_del_target' }) }
    );
    expect(del1.status).toBe(200);
    expect(mockStore['Companies/COMP_A/crm_customers/c_del_target'].is_deleted).toBe(true);

    const del2 = await DELETE(
      new NextRequest('http://localhost/api/sales/crm/customers/c_del_target', { method: 'DELETE' }),
      { params: Promise.resolve({ id: 'c_del_target' }) }
    );
    expect(del2.status).toBe(404);
  });
});
