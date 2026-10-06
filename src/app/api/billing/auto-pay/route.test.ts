import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  isAutoPayReady: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/billing/autoPayFlag', () => ({ isAutoPayReady: mocks.isAutoPayReady }));

let companyDataMock: Record<string, any> = {};
let pricingDataMock: Record<string, any> = {};
let privateBillingDataMock: Record<string, any> | null = null;

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (col: string) => ({
      doc: (id: string) => {
        if (col === 'Companies') {
          return {
            get: vi.fn(async () => ({ exists: true, data: () => companyDataMock })),
            collection: (sub: string) => ({
              doc: (_subId: string) => ({
                get: vi.fn(async () => ({
                  exists: Boolean(privateBillingDataMock),
                  data: () => privateBillingDataMock,
                })),
              }),
            }),
          };
        }
        if (col === 'SystemConfig' && id === 'Pricing') {
          return {
            get: vi.fn(async () => ({ exists: true, data: () => pricingDataMock })),
          };
        }
        return { get: vi.fn() };
      },
    }),
  }),
}));

import { GET } from './route';

const makeReq = () => new NextRequest('http://localhost:3000/api/billing/auto-pay');

describe('GET /api/billing/auto-pay route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-1',
      user: { uid: 'user-1' },
      userData: { company_code: 'COMP_1', role: 'master' },
      status: 200,
    });
    mocks.isAutoPayReady.mockResolvedValue(true);

    companyDataMock = {
      billing: {
        auto_pay: true,
        status: 'ACTIVE',
        card_label: '국민카드(5678)',
        next_charge_on: '2026-11-01',
        locked_amount: 30000,
      },
      activeModules: {
        core: { status: 'ACTIVE' },
      },
    };
    pricingDataMock = {
      priceCore: 30000,
      discountCore: 0,
    };
    privateBillingDataMock = {
      billing_key: 'bkey-1',
      status: 'ACTIVE',
    };
  });

  it('플래그 꺼짐 시 503 반환', async () => {
    mocks.isAutoPayReady.mockResolvedValue(false);
    const res = await GET(makeReq());
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toBe('SERVICE_UNAVAILABLE');
  });

  it('비소유자 접근 시 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'staff-1',
      user: { uid: 'staff-1' },
      userData: { company_code: 'COMP_1', role: 'staff' },
      status: 200,
    });
    const res = await GET(makeReq());
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('FORBIDDEN');
  });

  it('정상 조회 시 결제 상태 및 월 금액 반환', async () => {
    const res = await GET(makeReq());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      auto_pay: true,
      status: 'ACTIVE',
      card_label: '국민카드(5678)',
      next_charge_on: '2026-11-01',
      locked_amount: 30000,
      current_monthly_price: 30000,
      has_active_billing_key: true,
      end_reason: null,
    });
  });
});
