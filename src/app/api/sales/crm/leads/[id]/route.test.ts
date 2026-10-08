import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  canWriteCrm: vi.fn(),
  generateDocNumber: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('../../customers/crmWritePermission', () => ({ canWriteCrm: mocks.canWriteCrm }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));

let mockStore: Record<string, any>;
let setCount = 0;
let updateCount = 0;
let autoId = 1;

const mockDb = {
  collection: (colPath: string) => ({
    doc: (docId?: string) => {
      const id = docId || `auto_${autoId++}`;
      const path = `${colPath}/${id}`;
      return {
        id,
        path,
        get: async () => ({ id, exists: path in mockStore, data: () => mockStore[path] }),
        update: async (d: any) => {
          updateCount++;
          mockStore[path] = { ...mockStore[path], ...d };
        },
        set: async (d: any) => {
          setCount++;
          mockStore[path] = { ...d };
        },
        collection: (sub: string) => mockDb.collection(`${path}/${sub}`),
      };
    },
  }),
  runTransaction: async (fn: (tx: any) => Promise<any>) => {
    let hasWritten = false;
    const tx = {
      get: async (ref: any) => {
        if (hasWritten) throw new Error('Firestore transaction read after write violation');
        return ref.get();
      },
      set: (ref: any, data: any) => {
        hasWritten = true;
        setCount++;
        mockStore[ref.path] = { ...data };
      },
      update: (ref: any, data: any) => {
        hasWritten = true;
        updateCount++;
        mockStore[ref.path] = { ...mockStore[ref.path], ...data };
      },
    };
    return await fn(tx);
  },
};

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { PATCH, DELETE, POST } from './route';

const authed = {
  status: 200, uid: 'USR_01',
  userData: { company_code: 'COMP_A', role: 'sales_rep', user_name: '영업사원', uid: 'USR_01' },
};
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (url: string, method: string, body?: any) =>
  new NextRequest(`http://localhost${url}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

describe('Sales CRM Leads [id] Route API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = {};
    setCount = 0;
    updateCount = 0;
    autoId = 1;
    mocks.verifyUser.mockResolvedValue(authed);
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.canWriteCrm.mockResolvedValue(true);
    mocks.generateDocNumber.mockResolvedValue('CU-202610-00001');
  });

  it('인증 403 그대로 전달', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 403, error: 'Forbidden auth' });
    const res = await PATCH(req('/api/sales/crm/leads/lead1', 'PATCH', { status: 'CONTACTED' }), ctx('lead1'));
    expect(res.status).toBe(403);
  });

  it('모듈 미구독 403', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false, reason: 'No sales sub' });
    const res = await PATCH(req('/api/sales/crm/leads/lead1', 'PATCH', { status: 'CONTACTED' }), ctx('lead1'));
    expect(res.status).toBe(403);
  });

  it('쓰기 권한 없음 403 + 쓰기 0회', async () => {
    mocks.canWriteCrm.mockResolvedValue(false);
    const res = await PATCH(req('/api/sales/crm/leads/lead1', 'PATCH', { status: 'CONTACTED' }), ctx('lead1'));
    expect(res.status).toBe(403);
    expect(setCount + updateCount).toBe(0);
  });

  it('PATCH 허용값 200', async () => {
    mockStore['Companies/COMP_A/SalesLeads/lead1'] = { company_name: '테스트사', status: 'NEW' };
    const res = await PATCH(req('/api/sales/crm/leads/lead1', 'PATCH', { status: 'QUALIFIED' }), ctx('lead1'));
    expect(res.status).toBe(200);
    expect(mockStore['Companies/COMP_A/SalesLeads/lead1'].status).toBe('QUALIFIED');
  });

  it("'CONVERTED' 직접 지정 400", async () => {
    mockStore['Companies/COMP_A/SalesLeads/lead1'] = { company_name: '테스트사', status: 'NEW' };
    const res = await PATCH(req('/api/sales/crm/leads/lead1', 'PATCH', { status: 'CONVERTED' }), ctx('lead1'));
    expect(res.status).toBe(400);
  });

  it('이미 전환된 리드 409', async () => {
    mockStore['Companies/COMP_A/SalesLeads/lead1'] = { company_name: '테스트사', status: 'CONVERTED' };
    const res = await PATCH(req('/api/sales/crm/leads/lead1', 'PATCH', { status: 'LOST' }), ctx('lead1'));
    expect(res.status).toBe(409);
  });

  it('DELETE 200', async () => {
    mockStore['Companies/COMP_A/SalesLeads/lead1'] = { company_name: '테스트사', status: 'NEW' };
    const res = await DELETE(req('/api/sales/crm/leads/lead1', 'DELETE'), ctx('lead1'));
    expect(res.status).toBe(200);
    expect(mockStore['Companies/COMP_A/SalesLeads/lead1'].is_deleted).toBe(true);
  });

  it('이미 삭제 404 + 쓰기 0회', async () => {
    mockStore['Companies/COMP_A/SalesLeads/lead1'] = { company_name: '테스트사', is_deleted: true };
    const res = await DELETE(req('/api/sales/crm/leads/lead1', 'DELETE'), ctx('lead1'));
    expect(res.status).toBe(404);
    expect(setCount + updateCount).toBe(0);
  });

  it('전환 201 → set 1회·update 1회, 고객 문서에 source_lead_id', async () => {
    mockStore['Companies/COMP_A/SalesLeads/lead1'] = {
      company_name: 'ABC기업', contact_name: '이담당', contact_phone: '01012345678',
      contact_email: 'lead@abc.com', notes: '관심 많음', status: 'NEW',
    };
    const res = await POST(req('/api/sales/crm/leads/lead1?action=convert', 'POST'), ctx('lead1'));
    expect(res.status).toBe(201);
    expect(setCount).toBe(1);
    expect(updateCount).toBe(1);
    const json = await res.json();
    const custKey = `Companies/COMP_A/crm_customers/${json.customerId}`;
    expect(mockStore[custKey]).toBeDefined();
    expect(mockStore[custKey].source_lead_id).toBe('lead1');
    expect(mockStore[custKey].customer_name).toBe('ABC기업');
    expect(mockStore['Companies/COMP_A/SalesLeads/lead1'].status).toBe('CONVERTED');
    expect(mockStore['Companies/COMP_A/SalesLeads/lead1'].converted_customer_id).toBe(json.customerId);
  });

  it('같은 리드 두 번째 전환 200 alreadyConverted + set 0회', async () => {
    mockStore['Companies/COMP_A/SalesLeads/lead1'] = {
      company_name: 'ABC기업', status: 'CONVERTED', converted_customer_id: 'cust_existing_1',
    };
    const res = await POST(req('/api/sales/crm/leads/lead1?action=convert', 'POST'), ctx('lead1'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.alreadyConverted).toBe(true);
    expect(json.customerId).toBe('cust_existing_1');
    expect(setCount).toBe(0);
  });

  it('리드 이메일이 잘못된 형식이면 400 + set·update 0회', async () => {
    mockStore['Companies/COMP_A/SalesLeads/lead1'] = {
      company_name: 'ABC기업', contact_name: '이담당', contact_email: 'not-an-email',
    };
    const res = await POST(req('/api/sales/crm/leads/lead1?action=convert', 'POST'), ctx('lead1'));
    expect(res.status).toBe(400);
    expect(setCount).toBe(0);
    expect(updateCount).toBe(0);
  });

  it('삭제된 리드 전환 404', async () => {
    mockStore['Companies/COMP_A/SalesLeads/lead1'] = { company_name: 'ABC기업', is_deleted: true };
    const res = await POST(req('/api/sales/crm/leads/lead1?action=convert', 'POST'), ctx('lead1'));
    expect(res.status).toBe(404);
    expect(setCount + updateCount).toBe(0);
  });
});
