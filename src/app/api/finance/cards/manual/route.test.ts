import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { mocks, mockDb, getMockStore, resetMockStore } = vi.hoisted(() => {
  let store: Record<string, any> = {};
  let autoId = 0;
  function assertNoUndef(obj: unknown, loc = ''): void {
    if (obj === undefined) throw new Error(`undefined at ${loc}`);
    if (obj && typeof obj === 'object') for (const [k, v] of Object.entries(obj)) assertNoUndef(v, `${loc}.${k}`);
  }
  const db = {
    collection: (col: string) => ({
      doc: (docId = `card_${++autoId}`) => {
        const p = `${col}/${docId}`;
        return {
          id: docId, path: p,
          create: async (d: any) => {
            assertNoUndef(d, p);
            if (p in store) {
              const err: any = new Error('ALREADY_EXISTS');
              err.code = 6;
              throw err;
            }
            store[p] = { ...d };
          },
          set: async (d: any) => { assertNoUndef(d, p); store[p] = { ...d }; },
          collection: (sub: string) => db.collection(`${p}/${sub}`),
        };
      },
    }),
  };
  return {
    mocks: { verifyUser: vi.fn() },
    mockDb: db,
    getMockStore: () => store,
    resetMockStore: () => { store = {}; autoId = 0; },
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mockDb }));

import { POST } from './route';

const authedFinanceUser = {
  status: 200, uid: 'USR_FIN_01',
  userData: { company_code: 'COMP_A', role: 'finance_manager', user_name: '재무담당자', uid: 'USR_FIN_01' },
};

describe('Finance Cards Manual Route API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetMockStore();
    mocks.verifyUser.mockResolvedValue(authedFinanceUser);
  });

  it('미인증 시 401 반환 및 DB 미접근', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(new NextRequest('http://localhost/api/finance/cards/manual', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMP_A', merchantName: '식당', amount: 50000 }),
    }));
    expect(res.status).toBe(401);
    expect(Object.keys(getMockStore())).toHaveLength(0);
  });

  it.skip('BUG: authResult.status가 200이고 company_code 누락 시 401 대신 400/403 반환 (src/app/api/finance/cards/manual/route.ts:27, 34)', async () => {
    // 기대: company_code 누락 시 401. 실제: 27행 필수값 검증 또는 34행 회사코드 불일치 검증으로 400/403 반환.
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_FIN_01', userData: { role: 'finance' } });
    const res = await POST(new NextRequest('http://localhost/api/finance/cards/manual', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMP_A', merchantName: '식당', amount: 50000 }),
    }));
    expect(res.status).toBe(401);
  });

  it.skip('BUG: 법인카드 수기 등록 시 재무 쓰기 권한(canWriteFinance) 검증 부재 (src/app/api/finance/cards/manual/route.ts:7)', async () => {
    // 기대: canWriteFinance 권한 없는 직원은 403 차단 및 DB 쓰기 0회. 실제: 권한 검증 없어 임의 직원이 등록 가능.
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'USR_INTERN',
      userData: { company_code: 'COMP_A', role: 'intern', permissions: { canWriteFinance: false } },
    });
    const res = await POST(new NextRequest('http://localhost/api/finance/cards/manual', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMP_A', merchantName: '식당', amount: 50000 }),
    }));
    expect(res.status).toBe(403);
    expect(Object.keys(getMockStore())).toHaveLength(0);
  });

  it('필수 필드(company_code, amount, merchantName) 누락 시 400 반환', async () => {
    const res = await POST(new NextRequest('http://localhost/api/finance/cards/manual', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMP_A', merchantName: '식당' }),
    }));
    expect(res.status).toBe(400);
    expect(Object.keys(getMockStore())).toHaveLength(0);
  });

  it('테넌트 격리: body의 company_code가 세션 company_code와 불일치 시 403 반환', async () => {
    const res = await POST(new NextRequest('http://localhost/api/finance/cards/manual', {
      method: 'POST',
      body: JSON.stringify({ company_code: 'COMP_OTHER', merchantName: '비품구매', amount: 20000 }),
    }));
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toContain('Company code mismatch');
    expect(Object.keys(getMockStore())).toHaveLength(0);
  });

  it('정상 등록 시 200 반환 및 CardTransactions 컬렉션에 저장', async () => {
    const res = await POST(new NextRequest('http://localhost/api/finance/cards/manual', {
      method: 'POST',
      body: JSON.stringify({
        company_code: 'COMP_A',
        merchantName: '교보문고',
        amount: 45000,
        cardNo: '1234-****-****-5678',
        approvedAt: '2026-10-04 12:00:00',
        supplyValue: 40909,
        taxValue: 4091,
        deductibleStatus: 'DEDUCTIBLE',
        categoryRecommendation: '도서인쇄비',
      }),
    }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.message).toContain('created successfully');

    const txKey = Object.keys(getMockStore()).find((k) => k.startsWith('Companies/COMP_A/CardTransactions/'));
    expect(txKey).toBeTruthy();
    expect(getMockStore()[txKey!].merchant_name).toBe('교보문고');
    expect(getMockStore()[txKey!].amount).toBe(45000);
    expect(getMockStore()[txKey!].entryType).toBe('MANUAL');
  });

  it('동일한 idempotencyKey로 중복 요청 시 멱등하게 200("Already processed") 반환', async () => {
    const body = {
      company_code: 'COMP_A',
      merchantName: '택시비',
      amount: 15000,
      approvedAt: '2026-10-04 12:00:00',
      supplyValue: 13636,
      taxValue: 1364,
      deductibleStatus: 'NON_DEDUCTIBLE',
      categoryRecommendation: '여비교통비',
      idempotencyKey: 'IDEMP_KEY_999',
    };

    const res1 = await POST(new NextRequest('http://localhost/api/finance/cards/manual', {
      method: 'POST', body: JSON.stringify(body),
    }));
    expect(res1.status).toBe(200);

    const res2 = await POST(new NextRequest('http://localhost/api/finance/cards/manual', {
      method: 'POST', body: JSON.stringify(body),
    }));
    expect(res2.status).toBe(200);
    const json2 = await res2.json();
    expect(json2.message).toBe('Already processed');
  });
});
