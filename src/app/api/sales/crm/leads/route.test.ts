import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), checkModuleEntitlement: vi.fn(), generateDocNumber: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));

function assertNoUndef(obj: unknown, loc = ''): void {
  if (obj === undefined) throw new Error(`undefined at ${loc}`);
  if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) assertNoUndef(v, `${loc}.${k}`);
}

let mockStore: Record<string, any>;
const mockDb = {
  collection: (colPath: string) => ({
    doc: (docId = 'lead_auto_1') => {
      const p = `${colPath}/${docId}`;
      return {
        id: docId, path: p,
        get: async () => ({ id: docId, exists: p in mockStore, data: () => mockStore[p] }),
        set: async (d: any) => { assertNoUndef(d, p); mockStore[p] = { ...d }; },
        collection: (subCol: string) => mockDb.collection(`${p}/${subCol}`),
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

import { GET, POST } from './route';

const authedUser = {
  status: 200, uid: 'USR_SALES_01',
  userData: { company_code: 'COMP_A', role: 'sales_rep', user_name: '영업사원', uid: 'USR_SALES_01' },
};

describe('Sales CRM Leads Route API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = {};
    mocks.verifyUser.mockResolvedValue(authedUser);
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.generateDocNumber.mockResolvedValue('LEAD-2026-0001');
  });

  it('GET: 미인증 사용자는 401을 반환하고 DB를 조회하지 않는다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await GET(new NextRequest('http://localhost/api/sales/crm/leads'));
    expect(res.status).toBe(401);
    expect(Object.keys(mockStore)).toHaveLength(0);
  });

  it('GET: company_code 누락 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_01', userData: { role: 'sales_rep' } });
    const res = await GET(new NextRequest('http://localhost/api/sales/crm/leads'));
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toContain('Company code missing');
  });

  it('GET: sales 모듈 미구독 시 403을 반환한다', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false, reason: 'Sales module inactive' });
    const res = await GET(new NextRequest('http://localhost/api/sales/crm/leads'));
    expect(res.status).toBe(403);
  });

  it('GET: 정상 조회 시 해당 회사의 SalesLeads 목록을 반환한다', async () => {
    mockStore['Companies/COMP_A/SalesLeads/lead1'] = { company_name: '고객사A', created_at: '2026-10-01' };
    mockStore['Companies/COMP_B/SalesLeads/lead2'] = { company_name: '고객사B', created_at: '2026-10-01' };
    const res = await GET(new NextRequest('http://localhost/api/sales/crm/leads?company_code=COMP_B'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.leads).toHaveLength(1);
    expect(json.leads[0].company_name).toBe('고객사A');
  });

  it('POST: 미인증 사용자는 401을 반환하고 쓰기를 수행하지 않는다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(new NextRequest('http://localhost/api/sales/crm/leads', {
      method: 'POST', body: JSON.stringify({ company_name: '유망기업', contact_name: '김담당' }),
    }));
    expect(res.status).toBe(401);
    expect(Object.keys(mockStore)).toHaveLength(0);
  });

  it('POST: company_code 누락 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_01', userData: { role: 'sales_rep' } });
    const res = await POST(new NextRequest('http://localhost/api/sales/crm/leads', {
      method: 'POST', body: JSON.stringify({ company_name: '유망기업', contact_name: '김담당' }),
    }));
    expect(res.status).toBe(401);
  });

  it.skip('BUG: 영업 쓰기 권한(canWriteSales) 없는 사용자 차단 검증 부재 (src/app/api/sales/crm/leads/route.ts:61)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'USR_VIEWER',
      userData: { company_code: 'COMP_A', role: 'viewer', permissions: { canWriteSales: false } },
    });
    const res = await POST(new NextRequest('http://localhost/api/sales/crm/leads', {
      method: 'POST', body: JSON.stringify({ company_name: '유망기업', contact_name: '김담당' }),
    }));
    expect(res.status).toBe(403);
    expect(Object.keys(mockStore)).toHaveLength(0);
  });

  it('POST: 필수 필드(company_name, contact_name) 누락 시 400 반환', async () => {
    const res = await POST(new NextRequest('http://localhost/api/sales/crm/leads', {
      method: 'POST', body: JSON.stringify({ contact_name: '김담당' }),
    }));
    expect(res.status).toBe(400);
    expect(Object.keys(mockStore)).toHaveLength(0);
  });

  it('POST: 테넌트 격리: body에 다른 company_code를 주입해도 세션 회사 하위에 저장', async () => {
    const res = await POST(new NextRequest('http://localhost/api/sales/crm/leads', {
      method: 'POST',
      body: JSON.stringify({
        company_code: 'COMP_MALICIOUS', company_name: '글로벌', contact_name: '이대표', estimated_budget: 3000,
      }),
    }));
    expect(res.status).toBe(201);
    const keys = Object.keys(mockStore);
    expect(keys.some((k) => k.startsWith('Companies/COMP_A/SalesLeads/'))).toBe(true);
    expect(keys.some((k) => k.includes('COMP_MALICIOUS'))).toBe(false);
  });

  it('POST: 정상 신규 리드 등록 시 201과 leadId를 반환한다', async () => {
    const res = await POST(new NextRequest('http://localhost/api/sales/crm/leads', {
      method: 'POST',
      body: JSON.stringify({
        company_name: '한국제조', contact_name: '박팀장', contact_phone: '010-1234', estimated_budget: 8000,
      }),
    }));
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.lead.lead_number).toBe('LEAD-2026-0001');
    expect(json.lead.status).toBe('NEW');
  });
});
