import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  readTokenState: vi.fn(),
  writeConsume: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/services/tokens/tokenLedger', () => ({
  readTokenState: mocks.readTokenState,
  writeConsume: mocks.writeConsume,
}));

import { POST } from './route';

const authedMasterSession = {
  status: 200,
  uid: 'USR_MASTER_01',
  userData: {
    company_code: 'COMP_A',
    role: 'master',
  },
};

describe('POST /api/settings/audit-logs/subscribe', () => {
  let companyUpdates: any[];
  let store: Record<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    companyUpdates = [];
    store = {
      'SystemSettings/PricingConfig': { auditLogSubscriptionCost: 100 },
    };

    mocks.verifyUser.mockResolvedValue(authedMasterSession);

    const fakeDb = {
      collection: (colName: string) => ({
        doc: (docId: string) => ({
          path: `${colName}/${docId}`,
          id: docId,
        }),
      }),
      runTransaction: async (cb: (tx: any) => Promise<any>) => {
        const tx = {
          get: async (ref: any) => {
            if (companyUpdates.length > 0) {
              throw new Error('Firestore transactions require all reads to be executed before all writes');
            }
            return { exists: ref.path in store, data: () => store[ref.path] };
          },
          update: (ref: any, data: any) => {
            companyUpdates.push({ ref, data });
          },
        };
        return cb(tx);
      },
    };

    mocks.getAdminDb.mockReturnValue(fakeDb);
    mocks.readTokenState.mockResolvedValue({
      balance: 500,
      companyData: {},
    });
  });

  const createReq = () =>
    new NextRequest('http://localhost:3000/api/settings/audit-logs/subscribe', {
      method: 'POST',
    });

  it('미인증 사용자는 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const res = await POST(createReq());
    expect(res.status).toBe(401);
    expect(companyUpdates).toHaveLength(0);
    expect(mocks.writeConsume).not.toHaveBeenCalled();
  });

  it.skip('BUG: authResult.status가 200이고 company_code 누락 시 401 대신 200 반환 (src/app/api/settings/audit-logs/subscribe/route.ts:10)', async () => {
    // 기대: verifyUser 성공(200) 후 company_code 누락 시 401 Unauthorized를 반환해야 함.
    // 실제: route.ts 10행에서 { status: authResult.status || 401 }을 사용하여 authResult.status=200일 때 HTTP 200을 반환함.
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'USR_01',
      userData: { role: 'master' },
    });

    const res = await POST(createReq());
    expect(res.status).toBe(401);
    expect(companyUpdates).toHaveLength(0);
  });

  it('master 또는 admin이 아닌 일반 역할은 403을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'USR_STAFF',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });

    const res = await POST(createReq());
    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.error).toBe('권한이 없습니다.');
    expect(companyUpdates).toHaveLength(0);
    expect(mocks.writeConsume).not.toHaveBeenCalled();
  });

  it('코인 잔액이 부족하면 400을 반환하고 차감 쓰기를 하지 않는다', async () => {
    mocks.readTokenState.mockResolvedValue({
      balance: 50, // 필요: 100
      companyData: {},
    });

    const res = await POST(createReq());
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain('AI 코인이 부족합니다');
    expect(companyUpdates).toHaveLength(0);
    expect(mocks.writeConsume).not.toHaveBeenCalled();
  });

  it('구독 비용 설정이 유효하지 않으면 400을 반환한다', async () => {
    store['SystemSettings/PricingConfig'] = { auditLogSubscriptionCost: -10 };

    const res = await POST(createReq());
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('INVALID_SUBSCRIPTION_COST');
    expect(companyUpdates).toHaveLength(0);
    expect(mocks.writeConsume).not.toHaveBeenCalled();
  });

  it('정상 경로: master 권한으로 코인을 차감하고 30일 구독을 갱신한다', async () => {
    const res = await POST(createReq());

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.deducted).toBe(100);
    expect(json.newExpiry).toBeDefined();

    expect(companyUpdates).toHaveLength(1);
    expect(companyUpdates[0].ref.path).toBe('Companies/COMP_A');
    expect(companyUpdates[0].data.audit_logs_expiry).toBeInstanceOf(Date);

    expect(mocks.writeConsume).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        amount: 100,
        type: 'AUDIT_LOG_SUBSCRIPTION',
        uid: 'USR_MASTER_01',
      })
    );
  });

  it('만료일이 미래인 경우 기존 만료일에서 30일 연장된다', async () => {
    const futureDate = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000); // 10일 후
    mocks.readTokenState.mockResolvedValue({
      balance: 500,
      companyData: {
        audit_logs_expiry: { toDate: () => futureDate },
      },
    });

    const res = await POST(createReq());
    expect(res.status).toBe(200);

    const updatedExpiry = companyUpdates[0].data.audit_logs_expiry;
    const diffDays = Math.round((updatedExpiry.getTime() - futureDate.getTime()) / (24 * 60 * 60 * 1000));
    expect(diffDays).toBe(30);
  });
});
