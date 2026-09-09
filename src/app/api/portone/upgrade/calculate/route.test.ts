import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

describe('POST /api/portone/upgrade/calculate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-25T12:00:00Z'));

    // Default verifyUser: master role in COMP_01
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_master',
      userData: { company_code: 'COMP_01', role: 'master' },
    });

    // Default getAdminDb mock
    mocks.getAdminDb.mockReturnValue({
      collection: (colName: string) => {
        if (colName === 'SystemConfig') {
          return {
            doc: (docName: string) => {
              if (docName === 'Pricing') {
                return {
                  get: vi.fn().mockResolvedValue({
                    exists: true,
                    data: () => ({
                      monthlyBasic: 25000,
                      monthlyPro: 40000,
                      monthlyPremium: 80000,
                      salePercentage: 0,
                    }),
                  }),
                };
              }
              return { get: vi.fn().mockResolvedValue({ exists: false }) };
            },
          };
        }
        if (colName === 'Companies') {
          return {
            doc: (_companyCode: string) => ({
              get: vi.fn().mockResolvedValue({
                exists: true,
                data: () => ({
                  planType: 'BASIC',
                  billingKey: 'billing_key_123',
                  subscription_end_date: {
                    toDate: () => new Date('2026-09-04T12:00:00Z'),
                  },
                }),
              }),
            }),
          };
        }
        return { doc: () => ({ get: vi.fn().mockResolvedValue({ exists: false }) }) };
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('목표 플랜이 목록 밖일 때 400과 지원하지 않는 요금제 에러를 반환한다', async () => {
    const req = new NextRequest('http://localhost:3000/api/portone/upgrade/calculate', {
      method: 'POST',
      body: JSON.stringify({
        company_code: 'COMP_01',
        uid: 'user_master',
        targetPlanType: 'INVALID_PLAN_X',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body).toEqual({ error: '지원하지 않는 요금제입니다.' });
  });

  it('정상 목표 플랜 견적 계산 성공 시 200과 일할계산 결과를 반환한다', async () => {
    const req = new NextRequest('http://localhost:3000/api/portone/upgrade/calculate', {
      method: 'POST',
      body: JSON.stringify({
        company_code: 'COMP_01',
        uid: 'user_master',
        targetPlanType: 'PRO',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.currentPlanType).toBe('BASIC');
    expect(body.targetPlanType).toBe('PRO');
    expect(body.targetPrice).toBe(40000);
    expect(body.finalAmount).toBe(31660);
    expect(body.creditAmount).toBe(40000 - 31660);
  });

  it('현재 플랜이 TRIAL(목록 밖)인 경우 크레딧 0원으로 정가 전액 견적을 반환한다', async () => {
    mocks.getAdminDb.mockReturnValue({
      collection: (colName: string) => {
        if (colName === 'SystemConfig') {
          return {
            doc: () => ({
              get: vi.fn().mockResolvedValue({
                exists: true,
                data: () => ({
                  monthlyBasic: 25000,
                  monthlyPro: 40000,
                  monthlyPremium: 80000,
                  salePercentage: 0,
                }),
              }),
            }),
          };
        }
        if (colName === 'Companies') {
          return {
            doc: () => ({
              get: vi.fn().mockResolvedValue({
                exists: true,
                data: () => ({
                  planType: 'TRIAL',
                  billingKey: 'billing_key_123',
                  subscription_end_date: {
                    toDate: () => new Date('2026-09-04T12:00:00Z'),
                  },
                }),
              }),
            }),
          };
        }
        return { doc: () => ({ get: vi.fn().mockResolvedValue({ exists: false }) }) };
      },
    });

    const req = new NextRequest('http://localhost:3000/api/portone/upgrade/calculate', {
      method: 'POST',
      body: JSON.stringify({
        company_code: 'COMP_01',
        uid: 'user_master',
        targetPlanType: 'PRO',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.currentPlanType).toBe('TRIAL');
    expect(body.targetPlanType).toBe('PRO');
    expect(body.targetPrice).toBe(40000);
    expect(body.creditAmount).toBe(0);
    expect(body.finalAmount).toBe(40000);
  });
});
