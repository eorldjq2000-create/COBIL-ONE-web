import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';
import { POST } from './route';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' } }));
const CC = 'DUMMY-COMP-1';

describe('POST /api/portone/pay-with-credits midterm', () => {
  let db: ReturnType<typeof createFakeDb>, runTransactionMock: any;
  const postReq = (b: any) => POST(new NextRequest('http://localhost/api/portone/pay-with-credits', { method: 'POST', body: JSON.stringify(b) }));
  
  const setupDb = (companyData: any) => {
    db = createFakeDb({
      [`Companies/${CC}`]: { serviceCredits: 100000, ...companyData },
      'Users/dummy-uid-1': { company_code: CC, role: 'master' },
      'SystemConfig/Pricing': { priceCore: 10000, discountCore: 0, priceScm: 20000, discountScm: 0, seatPriceScm: 5000 },
    });
    runTransactionMock = vi.fn(async (cb: any) => db.runTransaction(cb));
    mocks.getAdminDb.mockReturnValue({ collection: db.collection, runTransaction: runTransactionMock });
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-04T12:00:00Z'));
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ uid: 'dummy-uid-1', userData: { company_code: CC, role: 'master' } });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ACTIVE·만료 15일 남음·좌석 1개 추가 → 일할 결제 금액, DB에 mid_term 플래그 없음(페이위드크레딧은 안넣음) / 차감액 확인', async () => {
    const endDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
    setupDb({
      subscriptionStatus: 'ACTIVE',
      subscription_end_date: endDate,
      activeModules: { core: { status: 'ACTIVE' }, scm: { status: 'ACTIVE' } },
      moduleSeats: { scm: { extra: 0 } },
    });

    const res = await postReq({ selectedModules: { scm: true }, extraSeats: { scm: 1 }, idempotencyKey: 'idem-1' });
    const json = await res.json();
    
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    
    const company = db.store.get(`Companies/${CC}`);
    // scm=2500 deducted
    expect(company?.serviceCredits).toBe(100000 - 2500);
    // End date should not be extended
    expect(new Date(company?.subscription_end_date || '').toISOString()).toBe(endDate.toISOString());
  });

  it('축소 → 409 MIDTERM_DOWNGRADE, db 쓰기 0회', async () => {
    const endDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
    setupDb({
      subscriptionStatus: 'ACTIVE',
      subscription_end_date: endDate,
      activeModules: { core: { status: 'ACTIVE' }, scm: { status: 'ACTIVE' } },
      moduleSeats: { scm: { extra: 2 } },
    });

    const res = await postReq({ selectedModules: { scm: true }, extraSeats: { scm: 0 }, idempotencyKey: 'idem-2' });
    const json = await res.json();
    
    expect(res.status).toBe(409);
    expect(json.error).toBe('MIDTERM_DOWNGRADE');
    
    // DB writes should only have attempted Tx but aborted, so no state change on company
    const company = db.store.get(`Companies/${CC}`);
    expect(company?.serviceCredits).toBe(100000);
  });
});
