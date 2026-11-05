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

describe('POST /api/portone/prepare-subscription (비일할 옵션 무료 유지 방지)', () => {
  let mockCreate: any, mockCompanyGet: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCreate = vi.fn();
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_master_123',
      userData: { company_code: 'COMP_RETAIN', role: 'master' },
    });
    mockCompanyGet = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({
        serviceCredits: 0,
        subscriptionStatus: 'EXPIRED',
        activeModules: {
          core: { status: 'ACTIVE' },
          finance: { status: 'ACTIVE' },
          addon_bank: { status: 'ACTIVE', qty: 3 },
        },
      }),
    });

    mocks.getAdminDb.mockReturnValue({
      runTransaction: async (cb: any) => cb(refDelegatingTx()),
      collection: (col: string) => ({
        where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
        doc: (id: string) => {
          if (col === 'SystemConfig') {
            return {
              get: vi.fn().mockResolvedValue({
                exists: true,
                data: () => ({
                  priceCore: 10000,
                  priceFinance: 30000,
                  addon_bank_monthly_per_account: 7000,
                }),
              }),
            };
          }
          if (col === 'Companies') {
            return {
              get: async () => ({ id: id || 'COMP_RETAIN', ...(await mockCompanyGet()) }),
              update: vi.fn(),
              collection: vi.fn(() => ({ where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })) })),
            };
          }
          if (col === 'PendingPayments') {
            return {
              create: mockCreate,
              set: vi.fn(),
              update: vi.fn(),
              get: vi.fn().mockResolvedValue({ exists: false }),
            };
          }
          return { get: vi.fn().mockResolvedValue({ exists: false }) };
        },
      }),
    });
  });

  it('만료 회사가 {core:true} 만 보내면 은행 3계좌 금액(21,000원) 포함되어 청구된다', async () => {
    // core(10,000) + finance(선택안함) + 은행3계좌(21,000) = 31,000원
    const res = await POST(postReq({ selectedModules: { core: true } }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    // core 10,000 + addon_bank 3 * 7000 = 21,000 => 31,000
    expect(json.amount).toBe(31000);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate.mock.calls[0][0].amount).toBe(31000);
    expect(mockCreate.mock.calls[0][0].addon_quantities).toEqual({ addon_bank: 3 });
  });

  it('명시적 false 면 제거되어 금액에서 제외된다', async () => {
    // core(10,000) + addon_bank(false) => 10,000원
    const res = await POST(postReq({ selectedModules: { core: true, addon_bank: false } }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.amount).toBe(10000);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate.mock.calls[0][0].amount).toBe(10000);
    expect(mockCreate.mock.calls[0][0].addon_quantities?.addon_bank).toBeUndefined();
  });
});
