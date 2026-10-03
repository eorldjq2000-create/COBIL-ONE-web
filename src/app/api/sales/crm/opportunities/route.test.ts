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
    doc: (docId = 'opp_auto_1') => {
      const p = `${colPath}/${docId}`;
      return {
        id: docId, path: p,
        get: async () => ({ id: docId, exists: p in mockStore, data: () => mockStore[p] }),
        set: async (d: any) => { assertNoUndef(d, p); mockStore[p] = { ...d }; },
        update: async (d: any) => {
          assertNoUndef(d, p);
          if (!(p in mockStore)) throw new Error(`Doc not found: ${p}`);
          mockStore[p] = { ...mockStore[p], ...d };
        },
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

import { GET, POST, PATCH } from './route';

const authedUser = {
  status: 200, uid: 'USR_01',
  userData: { company_code: 'COMP_A', role: 'sales_rep', user_name: '영업사원', uid: 'USR_01' },
};

describe('Sales CRM Opportunities Route API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockStore = {};
    mocks.verifyUser.mockResolvedValue(authedUser);
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.generateDocNumber.mockResolvedValue('OPP-2026-0001');
  });

  it('GET: 미인증 시 401 반환 및 DB 미조회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await GET(new NextRequest('http://localhost/api/sales/crm/opportunities'));
    expect(res.status).toBe(401);
    expect(Object.keys(mockStore)).toHaveLength(0);
  });

    it('company_code 누락 시 401 반환', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_01', userData: { role: 'sales_rep' } });
      const res = await GET(new NextRequest('http://localhost/api/sales/crm/opportunities'));
      expect(res.status).toBe(401);
    });

    it('sales 모듈 권한 없으면 403 반환', async () => {
      mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false, reason: 'Forbidden' });
      const res = await GET(new NextRequest('http://localhost/api/sales/crm/opportunities'));
      expect(res.status).toBe(403);
    });

    it('정상 조회 시 세션 회사의 기회 목록 반환 (테넌트 격리)', async () => {
      mockStore['Companies/COMP_A/SalesOpportunities/o1'] = { opportunity_name: 'A사 딜' };
      mockStore['Companies/COMP_B/SalesOpportunities/o2'] = { opportunity_name: 'B사 딜' };
      const res = await GET(new NextRequest('http://localhost/api/sales/crm/opportunities?company_code=COMP_B'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.opportunities).toHaveLength(1);
      expect(json.opportunities[0].opportunity_name).toBe('A사 딜');
    });

  it('POST: 미인증 시 401 반환 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(new NextRequest('http://localhost/api/sales/crm/opportunities', {
      method: 'POST', body: JSON.stringify({ opportunity_name: '딜', customer_name: '고객' }),
    }));
    expect(res.status).toBe(401);
    expect(Object.keys(mockStore)).toHaveLength(0);
  });

    it('company_code 누락 시 401 반환', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'U1', userData: { role: 'sales_rep' } });
      const res = await POST(new NextRequest('http://localhost/api/sales/crm/opportunities', {
        method: 'POST', body: JSON.stringify({ opportunity_name: '딜', customer_name: '고객' }),
      }));
      expect(res.status).toBe(401);
    });

    it.skip('BUG: 영업 쓰기 권한(canWriteSales) 없는 사용자 차단 검증 부재 (src/app/api/sales/crm/opportunities/route.ts:62)', async () => {
      // 기대: canWriteSales 없는 사용자 403 차단 및 DB 쓰기 0회. 실제: 모듈 구독만 보고 통과시켜 201 생성.
      mocks.verifyUser.mockResolvedValue({
        status: 200, uid: 'U1', userData: { company_code: 'COMP_A', permissions: { canWriteSales: false } },
      });
      const res = await POST(new NextRequest('http://localhost/api/sales/crm/opportunities', {
        method: 'POST', body: JSON.stringify({ opportunity_name: '딜', customer_name: '고객' }),
      }));
      expect(res.status).toBe(403);
    });

    it('필수 필드(opportunity_name, customer_name) 누락 시 400 반환', async () => {
      const res = await POST(new NextRequest('http://localhost/api/sales/crm/opportunities', {
        method: 'POST', body: JSON.stringify({ opportunity_name: '딜' }),
      }));
      expect(res.status).toBe(400);
      expect(Object.keys(mockStore)).toHaveLength(0);
    });

    it('테넌트 격리: body의 company_code 무시하고 세션 회사 하위에 등록', async () => {
      const res = await POST(new NextRequest('http://localhost/api/sales/crm/opportunities', {
        method: 'POST',
        body: JSON.stringify({ company_code: 'COMP_X', opportunity_name: '딜1', customer_name: '고객1' }),
      }));
      expect(res.status).toBe(201);
      const keys = Object.keys(mockStore);
      expect(keys.some((k) => k.startsWith('Companies/COMP_A/SalesOpportunities/'))).toBe(true);
      expect(keys.some((k) => k.includes('COMP_X'))).toBe(false);
    });

    it('정상 등록 시 201과 docNumber를 반환한다', async () => {
      const res = await POST(new NextRequest('http://localhost/api/sales/crm/opportunities', {
        method: 'POST',
        body: JSON.stringify({ opportunity_name: '스마트팩토리', customer_name: '코빌테크', expected_amount: 1000 }),
      }));
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.opportunity.opportunity_number).toBe('OPP-2026-0001');
      expect(json.opportunity.stage).toBe('LEAD');
    });

    it('PATCH: 미인증 시 401 반환', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const res = await PATCH(new NextRequest('http://localhost/api/sales/crm/opportunities', {
        method: 'PATCH', body: JSON.stringify({ opportunityId: 'o1', nextStage: 'QUALIFIED' }),
      }));
      expect(res.status).toBe(401);
    });

    it.skip('BUG: 영업 쓰기 권한(canWriteSales) 없는 사용자 PATCH 차단 부재 (src/app/api/sales/crm/opportunities/route.ts:139)', async () => {
      // 기대: canWriteSales 없는 사용자 403 차단. 실제: 검증 없이 전이 수행.
      mocks.verifyUser.mockResolvedValue({
        status: 200, uid: 'U1', userData: { company_code: 'COMP_A', permissions: { canWriteSales: false } },
      });
      const res = await PATCH(new NextRequest('http://localhost/api/sales/crm/opportunities', {
        method: 'PATCH', body: JSON.stringify({ opportunityId: 'o1', nextStage: 'QUALIFIED' }),
      }));
      expect(res.status).toBe(403);
    });

    it('필수 파라미터 누락 시 400 반환', async () => {
      const res = await PATCH(new NextRequest('http://localhost/api/sales/crm/opportunities', {
        method: 'PATCH', body: JSON.stringify({ nextStage: 'QUALIFIED' }),
      }));
      expect(res.status).toBe(400);
    });

    it('타사 또는 미존재 문서 ID 수정 시 404 반환', async () => {
      const res = await PATCH(new NextRequest('http://localhost/api/sales/crm/opportunities', {
        method: 'PATCH', body: JSON.stringify({ opportunityId: 'not_found', nextStage: 'QUALIFIED' }),
      }));
      expect(res.status).toBe(404);
    });

    it('정상 단계 전이(LEAD -> QUALIFIED) 성공 시 200 반환', async () => {
      mockStore['Companies/COMP_A/SalesOpportunities/o1'] = { stage: 'LEAD', opportunity_name: '딜' };
      const res = await PATCH(new NextRequest('http://localhost/api/sales/crm/opportunities', {
        method: 'PATCH', body: JSON.stringify({ opportunityId: 'o1', nextStage: 'QUALIFIED' }),
      }));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.opportunity.stage).toBe('QUALIFIED');
      expect(mockStore['Companies/COMP_A/SalesOpportunities/o1'].stage).toBe('QUALIFIED');
    });
});
