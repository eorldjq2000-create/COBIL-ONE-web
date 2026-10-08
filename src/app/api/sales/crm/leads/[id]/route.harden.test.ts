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
let directGetCount = 0;
let txGetCount = 0;
let txSetCount = 0;
let txUpdateCount = 0;
let txGetOverride: ((path: string) => any) | null = null;

const mockDb = {
  collection: (colPath: string) => ({
    doc: (docId?: string) => {
      const id = docId || 'auto_id';
      const path = `${colPath}/${id}`;
      return {
        id,
        path,
        get: async () => {
          directGetCount++;
          return { id, exists: path in mockStore, data: () => mockStore[path] };
        },
        update: async (d: any) => {
          mockStore[path] = { ...mockStore[path], ...d };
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
        txGetCount++;
        if (txGetOverride) {
          const override = txGetOverride(ref.path);
          if (override !== undefined) return override;
        }
        return ref.get();
      },
      set: (ref: any, data: any) => {
        hasWritten = true;
        txSetCount++;
        mockStore[ref.path] = { ...data };
      },
      update: (ref: any, data: any) => {
        hasWritten = true;
        txUpdateCount++;
        mockStore[ref.path] = { ...mockStore[ref.path], ...data };
      },
    };
    return await fn(tx);
  },
};

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { PATCH, POST } from './route';

const authed = {
  status: 200,
  uid: 'USR_01',
  userData: { company_code: 'COMP_A', role: 'sales_rep', user_name: '영업사원', uid: 'USR_01' },
};
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (url: string, method: string, body?: any) =>
  new NextRequest(`http://localhost${url}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

describe('Sales CRM Leads [id] Harden Tests (HARDEN1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = {};
    directGetCount = 0;
    txGetCount = 0;
    txSetCount = 0;
    txUpdateCount = 0;
    txGetOverride = null;
    mocks.verifyUser.mockResolvedValue(authed);
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.canWriteCrm.mockResolvedValue(true);
    mocks.generateDocNumber.mockResolvedValue('CU-202610-00001');
  });

  it("상태가 'QUALIFIED' 인데 converted_customer_id 있는 리드 전환 → 200 alreadyConverted + set 0회", async () => {
    mockStore['Companies/COMP_A/SalesLeads/lead1'] = {
      company_name: '테스트사',
      status: 'QUALIFIED',
      converted_customer_id: 'cust_abc_123',
    };
    const res = await POST(req('/api/sales/crm/leads/lead1?action=convert', 'POST'), ctx('lead1'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.alreadyConverted).toBe(true);
    expect(json.customerId).toBe('cust_abc_123');
    expect(txSetCount).toBe(0);
    expect(txUpdateCount).toBe(0);
  });

  it('같은 리드 PATCH → 409 + update 0회', async () => {
    mockStore['Companies/COMP_A/SalesLeads/lead1'] = {
      company_name: '테스트사',
      status: 'QUALIFIED',
      converted_customer_id: 'cust_abc_123',
    };
    const res = await PATCH(req('/api/sales/crm/leads/lead1', 'PATCH', { status: 'CONTACTED' }), ctx('lead1'));
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toContain('이미 전환된 리드');
    expect(txUpdateCount).toBe(0);
  });

  it('정상 리드 PATCH 는 트랜잭션 안에서 get 1회·update 1회', async () => {
    mockStore['Companies/COMP_A/SalesLeads/lead1'] = {
      company_name: '테스트사',
      status: 'NEW',
    };
    const res = await PATCH(req('/api/sales/crm/leads/lead1', 'PATCH', { status: 'CONTACTED' }), ctx('lead1'));
    expect(res.status).toBe(200);
    expect(txGetCount).toBe(1);
    expect(txUpdateCount).toBe(1);
    expect(mockStore['Companies/COMP_A/SalesLeads/lead1'].status).toBe('CONTACTED');
  });

  it('트랜잭션 안 재확인에서 삭제됨이면 404 + update 0회', async () => {
    mockStore['Companies/COMP_A/SalesLeads/lead1'] = {
      company_name: '테스트사',
      status: 'NEW',
      is_deleted: false,
    };
    // 트랜잭션 내부 get 시점에 이미 삭제된 상태로 변경된 시나리오
    txGetOverride = () => ({
      exists: true,
      data: () => ({ company_name: '테스트사', status: 'NEW', is_deleted: true }),
    });

    const res = await PATCH(req('/api/sales/crm/leads/lead1', 'PATCH', { status: 'CONTACTED' }), ctx('lead1'));
    expect(res.status).toBe(404);
    expect(txUpdateCount).toBe(0);
  });
});
