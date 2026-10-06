import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';
import { refDelegatingTx } from '@/lib/billing/testing/refTx';

const postReq = (body: any) =>
  new NextRequest('http://localhost/api/portone/prepare-subscription', {
    method: 'POST',
    body: JSON.stringify(body),
  });

import { afterEach } from 'vitest';

describe('POST /api/portone/prepare-subscription midterm', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-04T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  let pendingDocsMap: Map<string, any>, mockCreate: any, mockSet: any, mockUpdate: any, mockPricingGet: any, mockCompanyGet: any, capturedDocIds: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    pendingDocsMap = new Map();
    capturedDocIds = [];
    mockCreate = vi.fn();
    mockSet = vi.fn().mockResolvedValue(undefined);
    mockUpdate = vi.fn().mockResolvedValue(undefined);
    mocks.verifyUser.mockResolvedValue({ uid: 'user_master_123', userData: { company_code: 'AUTH_COMPANY', role: 'master' } });
    mockPricingGet = vi.fn().mockResolvedValue({ exists: true, data: () => ({ priceCore: 10000, discountCore: 0, priceScm: 20000, discountScm: 0, seatPriceScm: 5000 }) });
    
    // We will set mockCompanyGet inside each test for active/midterm cases
    mocks.getAdminDb.mockReturnValue({
      runTransaction: async (cb: any) => cb(refDelegatingTx()),
      collection: (col: string) => ({
        where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
        doc: (id: string) => {
          if (col === 'SystemConfig') return { get: mockPricingGet };
          if (col === 'Companies') return {
            get: async () => ({ id: id || 'AUTH_COMPANY', ...(await mockCompanyGet()) }), update: mockUpdate,
            collection: vi.fn(() => ({ where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })) })),
          };
          if (col === 'PendingPayments') {
            capturedDocIds.push(id);
            return {
              create: vi.fn((data: any) => {
                mockCreate(data);
                if (pendingDocsMap.has(id)) { const err: any = new Error('Document already exists'); err.code = 6; throw err; }
                pendingDocsMap.set(id, { ...data });
              }),
              set: mockSet, update: mockUpdate,
              get: vi.fn(async () => ({ exists: pendingDocsMap.has(id), data: () => pendingDocsMap.get(id) })),
            };
          }
          if (col === 'IdempotencyKeys') {
            return {
              get: vi.fn().mockResolvedValue({ exists: false }),
              set: mockSet
            };
          }
          return { get: vi.fn().mockResolvedValue({ exists: false }) };
        },
      }),
    });
  });

  it('ACTIVE·만료 15일 남음·좌석 1개 추가 → 일할 결제 금액, mid_term true', async () => {
    const endDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
    mockCompanyGet = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({
        serviceCredits: 0,
        subscriptionStatus: 'ACTIVE',
        subscription_end_date: endDate,
        activeModules: { core: { status: 'ACTIVE' }, scm: { status: 'ACTIVE' } }, moduleSeats: { scm: { extra: 0 } }
      })
    });

    const req = postReq({ selectedModules: { scm: true }, extraSeats: { scm: 1 } });
    req.headers.set('idempotency-key', 'idem-1234');
    
    const res = await POST(req);
    const json = await res.json();
    
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.mid_term).toBe(true);
    expect(json.mid_term_end_date).toBe(endDate.toISOString());

    expect(mockCreate).toHaveBeenCalledTimes(1);
    const saved = mockCreate.mock.calls[0][0];
    
    // scm=2500 (since seat is 5000 and 15 days left)
    expect(saved.mid_term).toBe(true);
    expect(saved.mid_term_end_date).toBe(endDate.toISOString());
    expect(saved.amount).toBe(2500);
  });

  it('축소 → 409 MIDTERM_DOWNGRADE, db 쓰기 0회', async () => {
    const endDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
    mockCompanyGet = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({
        serviceCredits: 0,
        subscriptionStatus: 'ACTIVE',
        subscription_end_date: endDate,
        activeModules: { core: { status: 'ACTIVE' }, scm: { status: 'ACTIVE' } }, moduleSeats: { scm: { extra: 2 } }
      })
    });

    // reducing seat from 2 to 0
    const req = postReq({ selectedModules: { scm: true }, extraSeats: { scm: 0 } });
    req.headers.set('idempotency-key', 'idem-1235');

    const res = await POST(req);
    const json = await res.json();
    console.log("JSON RES 2:", json);
    
    expect(res.status).toBe(409);
    expect(json.error).toBe('MIDTERM_DOWNGRADE');
    
    expect(mockCreate).toHaveBeenCalledTimes(0);
    expect(mockUpdate).toHaveBeenCalledTimes(0);
  });

  it('트랜잭션 안·밖 subscription_revision 이 다르면 409 SUBSCRIPTION_CHANGED, create 0회', async () => {
    const endDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
    const company = (rev: number) => ({
      exists: true,
      data: () => ({
        serviceCredits: 0, subscriptionStatus: 'ACTIVE', subscription_end_date: endDate, subscription_revision: rev,
        activeModules: { core: { status: 'ACTIVE' }, scm: { status: 'ACTIVE' } }, moduleSeats: { scm: { extra: 0 } },
      }),
    });
    mockCompanyGet = vi.fn().mockResolvedValueOnce(company(1)).mockResolvedValueOnce(company(2));

    const req = postReq({ selectedModules: { scm: true }, extraSeats: { scm: 1 } });
    req.headers.set('idempotency-key', 'idem-1236');

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.error).toBe('SUBSCRIPTION_CHANGED');
    expect(mockCreate).toHaveBeenCalledTimes(0);
  });
});
