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

describe('POST /api/portone/prepare-subscription (Catalog & Sale Rules)', () => {
  let mockCreate: any, mockPricingGet: any, mockCompanyGet: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCreate = vi.fn();
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_master_123',
      userData: { company_code: 'AUTH_COMPANY', role: 'master' },
    });
    mockPricingGet = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({}),
    });
    mockCompanyGet = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({ serviceCredits: 0, activeModules: { core: { status: 'ACTIVE' } } }),
    });

    mocks.getAdminDb.mockReturnValue({
      runTransaction: async (cb: any) => cb(refDelegatingTx()),
      collection: (col: string) => ({
        where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
        doc: (id: string) => {
          if (col === 'SystemConfig') return { get: mockPricingGet };
          if (col === 'Companies') return {
            get: async () => ({ id: id || 'AUTH_COMPANY', ...(await mockCompanyGet()) }), update: vi.fn(),
            collection: vi.fn(() => ({ where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })) })),
          };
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

  it('① core 만 선택 -> 200, 금액 = core 가격 (10,000원)', async () => {
    const res = await POST(postReq({ selectedModules: { core: true } }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.amount).toBe(10000);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate.mock.calls[0][0].amount).toBe(10000);
  });

  it('② scm 선택 + 회사에 scm 없음 -> 200 정상 진행 (카드 18 B 판매 재개)', async () => {
    mockCompanyGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ serviceCredits: 0, activeModules: { core: { status: 'ACTIVE' } } }),
    });
    const res = await POST(postReq({ selectedModules: { scm: true } }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.amount).toBe(20000);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('③ scm 선택 + 회사 scm ACTIVE -> 200, 금액 = 20,000원 (기존 보유 갱신)', async () => {
    mockCompanyGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        serviceCredits: 0,
        activeModules: { core: { status: 'ACTIVE' }, scm: { status: 'ACTIVE' } },
      }),
    });
    const res = await POST(postReq({ selectedModules: { scm: true } }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.amount).toBe(20000);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('④ qms 선택 -> 200 정상 진행 (카드 18 B 판매 재개)', async () => {
    const res = await POST(postReq({ selectedModules: { qms: true } }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.amount).toBe(25000);
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });

  it('⑤ 빈 선택 -> 기존 400 유지 + PendingPayments 쓰기 0', async () => {
    const res = await POST(postReq({ selectedModules: {} }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('선택된 모듈이 없습니다.');
    expect(mockCreate).toHaveBeenCalledTimes(0);
  });

  it('⑥ 6개 판매 모듈 전부 -> 25% 할인 적용 (core 포함 6개 묶음 할인: 120,000원 -> 90,000원)', async () => {
    const res = await POST(
      postReq({
        selectedModules: {
          core: true,
          production: true,
          sales: true,
          finance: true,
          hr: true,
          approval: true,
        },
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.amount).toBe(90000);
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockCreate.mock.calls[0][0].amount).toBe(90000);
  });

  it('⑦ addon_hometax 선택 (finance 보유) -> 200, 금액 = core(10,000) + hometax(40,000) = 50,000원', async () => {
    mockCompanyGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ serviceCredits: 0, activeModules: { core: { status: 'ACTIVE' }, finance: { status: 'ACTIVE' } } }),
    });
    const res = await POST(postReq({ selectedModules: { core: true, addon_hometax: true } }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.amount).toBe(50000);
    expect(mockCreate.mock.calls[0][0].amount).toBe(50000);
  });

  it('⑧ addon_bank 선택 (수량 3) -> 200, 금액 = core(10,000) + finance(30,000) + bank(7,000*3=21,000) = 61,000원', async () => {
    const res = await POST(postReq({
      selectedModules: { core: true, finance: true, addon_bank: true },
      addonQuantities: { addon_bank: 3 },
    }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.amount).toBe(61000);
    expect(mockCreate.mock.calls[0][0].amount).toBe(61000);
  });

  it('⑨ addon_hometax 선택 시 finance 미보유 및 미선택 -> 400 MODULE_NOT_FOR_SALE', async () => {
    const res = await POST(postReq({ selectedModules: { core: true, addon_hometax: true } }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('MODULE_NOT_FOR_SALE');
    expect(json.module).toBe('addon_hometax');
  });
});
