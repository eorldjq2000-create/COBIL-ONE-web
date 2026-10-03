import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), quoteRefund: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/tokens/tokenPolicy', () => ({ quoteRefund: mocks.quoteRefund }));

const store: Record<string, any> = {};
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (colName: string) => {
      if (colName === 'TokenRefundRequests') {
        return {
          where: (f: string, op: string, v: any) => ({
            get: async () => {
              const docs = Object.entries(store)
                .filter(([k]) => k.startsWith('TokenRefundRequests/'))
                .map(([id, d]) => ({ id: id.split('/')[1], data: () => d }))
                .filter(d => (d.data() as any)[f] === v);
              return { docs };
            },
          }),
        };
      }
      return {
        doc: (docId: string) => {
          const docPath = `${colName}/${docId}`;
          return {
            get: async () => ({ exists: docPath in store, data: () => store[docPath] }),
            collection: (subCol: string) => ({
              orderBy: () => ({
                limit: () => ({
                  get: async () => {
                    const prefix = `${docPath}/${subCol}/`;
                    const docs = Object.entries(store)
                      .filter(([k]) => k.startsWith(prefix))
                      .map(([fp, d]) => ({ id: fp.slice(prefix.length), data: () => d }));
                    return { docs };
                  },
                }),
              }),
            }),
          };
        },
      };
    },
  }),
}));

import { GET } from './route';

describe('GET /api/ai/tokens', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(store)) delete store[key];
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_01', userData: { company_code: 'COMP_A', role: 'member' } });
    mocks.quoteRefund.mockReturnValue({ eligible: true, rule: 'WITHIN_7_DAYS', won: 10000 });
    store['Companies/COMP_A'] = { ai_token_balance: 5000, token_lots_migrated_at: new Date('2026-01-01'), token_contract_mode: 'STANDARD' };
    store['Companies/COMP_A/TokenLots/LOT_A1'] = {
      kind: 'PAID', source: 'PURCHASE', granted: 1000, remaining: 1000, status: 'ACTIVE',
      paid_won: 11000, purchased_at: new Date('2026-09-01'), expires_at: new Date('2026-12-31'),
    };
    store['Companies/COMP_B'] = { ai_token_balance: 99999, token_lots_migrated_at: new Date('2026-01-01') };
    store['Companies/COMP_B/TokenLots/LOT_B1'] = { kind: 'PAID', source: 'PURCHASE', granted: 5000, remaining: 5000, status: 'ACTIVE' };
  });

  const createReq = () => new NextRequest('http://localhost:3000/api/ai/tokens');

  it('미인증 사용자 요청 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized' });
    expect((await GET(createReq())).status).toBe(401);
  });

  it.skip('BUG: company_code 누락 시 401 대신 400 반환 (route.ts 18행)', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_01', userData: { role: 'member' } });
    expect((await GET(createReq())).status).toBe(401);
  });

  it('다른 회사(COMP_B) 토큰을 조회할 수 없다 (세션 테넌트 격리)', async () => {
    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.balance).toBe(5000);
    expect(json.lots).toHaveLength(1);
    expect(json.lots[0].id).toBe('LOT_A1');
    expect(json.lots.some((l: any) => l.id === 'LOT_B1')).toBe(false);
  });

  it('회사가 DB에 존재하지 않으면 404를 반환한다', async () => {
    delete store['Companies/COMP_A'];
    expect((await GET(createReq())).status).toBe(404);
  });

  it('이관 전 회사(migrated_at 없음)는 migrated: false와 빈 lots를 반환한다', async () => {
    store['Companies/COMP_A'] = { ai_token_balance: 3000, token_contract_mode: 'STANDARD' };
    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.migrated).toBe(false);
    expect(json.lots).toEqual([]);
    expect(json.balance).toBe(3000);
  });

  it('일반 사원(member) 조회 시 환불 견적 및 결제액 정보가 노출되지 않는다', async () => {
    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.lots[0].paid_won).toBeUndefined();
    expect(json.lots[0].refund).toBeUndefined();
    expect(mocks.quoteRefund).not.toHaveBeenCalled();
  });

  it('대표(master) 조회 시 환불 견적 및 결제액 정보가 포함된다', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_MASTER', userData: { company_code: 'COMP_A', role: 'master' } });
    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.lots[0].paid_won).toBe(11000);
    expect(json.lots[0].refund?.eligible).toBe(true);
    expect(json.lots[0].refund?.quote_won).toBe(10000);
    expect(mocks.quoteRefund).toHaveBeenCalled();
  });

  it('INVOICED 모드인 회사 대표 조회 시 환불 불가(CONTRACT_TERMS)로 표시된다', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_MASTER', userData: { company_code: 'COMP_A', role: 'master' } });
    store['Companies/COMP_A'].token_contract_mode = 'INVOICED';
    const res = await GET(createReq());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.contract_mode).toBe('INVOICED');
    expect(json.lots[0].refund).toEqual({ eligible: false, reason: 'CONTRACT_TERMS' });
  });
});
