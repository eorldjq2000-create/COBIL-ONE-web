import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { toast } from 'sonner';
import { unionPayerModuleAccess } from '@/lib/billing/seatPurchase';
import { applySubscriptionPayment } from '@/lib/billing/applySubscriptionPayment';
import { useBillingPaymentActions } from '@/app/[lang]/settings/billing/components/useBillingPaymentActions';
import { seedBilling, CC } from '@/lib/billing/testing/seedBilling';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  verifyUser: vi.fn(),
  apiFetch: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' },
}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useRef: <T,>(initial: T) => ({ current: initial }),
  useEffect: vi.fn(),
}));
vi.mock('@/contexts/FeatureFlagContext', () => ({ useFeatureFlags: () => ({ isAutoPayReady: false }) }));

import { POST as creditPost } from '@/app/api/portone/pay-with-credits/route';
import { POST as preparePost } from '@/app/api/portone/prepare-subscription/route';

describe('6차 수정 - 결제 및 좌석 단위 테스트 (*.fix6.test.ts)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ uid: 'user-1', userData: { company_code: CC, role: 'master' } });
  });

  it('1. unionPayerModuleAccess: 결제자 moduleAccess 배열은 합집합으로 확장, 필드 없음은 보존', () => {
    const users = [
      { uid: 'payer1', moduleAccess: ['sales'], role: 'master' },
      { uid: 'payer2', role: 'master' },
      { uid: 'other', moduleAccess: ['sales'], role: 'staff' },
    ];
    const res1 = unionPayerModuleAccess(users, 'payer1', ['sales', 'scm']);
    expect(res1[0].moduleAccess).toEqual(['sales', 'scm']);
    expect(res1[1].moduleAccess).toBeUndefined();
    expect(res1[2].moduleAccess).toEqual(['sales']);

    const res2 = unionPayerModuleAccess(users, 'payer2', ['sales', 'scm']);
    expect(res2[1].moduleAccess).toBeUndefined();
  });

  it('2. 크레딧 결제 409 SEAT_BELOW_ASSIGNED 응답에 module, capacity, required 포함', async () => {
    const db = seedBilling({
      company: { serviceCredits: 100000, activeModules: { core: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' } } },
      pricing: { seatIncludedSales: 5, seatPriceSales: 3000, priceSales: 35000 },
      staff: 7,
    });
    mocks.getAdminDb.mockReturnValue(db);

    const req = new NextRequest('http://localhost/api/portone/pay-with-credits', {
      method: 'POST',
      body: JSON.stringify({
        selectedModules: { sales: true },
        extraSeats: { sales: 0 },
        idempotencyKey: 'idem-cred-409-test',
      }),
    });

    const res = await creditPost(req);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toBe('SEAT_BELOW_ASSIGNED');
    expect(json.module).toBe('sales');
    expect(json.capacity).toBe(5);
    expect(json.required).toBe(8);
  });

  it('3. 회사 코드 대소문자 불일치: prepare는 409 COMPANY_NOT_FOUND, apply는 COMPANY_NOT_FOUND_REFUND_REQUIRED', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user-case',
      userData: { company_code: 'cobil_low', role: 'master' },
      status: 200,
    });
    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => ({
        doc: (id: string) => ({
          _path: `${col}/${id}`,
          get: vi.fn().mockResolvedValue({ id: 'COBIL_LOW', exists: true, data: () => ({}) }),
        }),
      }),
    });

    const prepReq = new NextRequest('http://localhost/api/portone/prepare-subscription', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-case-12345678' },
      body: JSON.stringify({ selectedModules: { sales: true } }),
    });
    const prepRes = await preparePost(prepReq);
    expect(prepRes.status).toBe(409);
    expect((await prepRes.json()).error).toBe('COMPANY_NOT_FOUND');

    const db = createFakeDb({
      'Companies/COBIL_UPPER': { subscriptionStatus: 'ACTIVE' },
      'Users/user-1': { company_code: 'cobil_upper', role: 'master' },
    });
    mocks.getAdminDb.mockReturnValue(db);
    const applyRes = await db.runTransaction(async (tx) =>
      applySubscriptionPayment({
        db: db as any,
        tx,
        paymentId: 'pay-case-1',
        pendingData: { company_code: 'cobil_upper', uid: 'user-1' },
        endDate: new Date(),
      })
    );
    expect(applyRes.success).toBe(false);
    expect(applyRes.code).toBe('COMPANY_NOT_FOUND_REFUND_REQUIRED');
  });

  it('4. adjustShortfall: unitPrice > 0이면 extra 올림, unitPrice === 0이면 extra 불변 및 경고 토스트', async () => {
    let extraState: Record<string, number> = {};
    const setExtraSeats = vi.fn((updater: any) => { extraState = updater(extraState); });
    const seatStatus = {
      modules: {
        sales: { included: 5, unitPrice: 3000 },
        finance: { included: 5, unitPrice: 0 },
      },
    };

    const actions = useBillingPaymentActions({
      agreePenalty: true,
      aiPricingConfig: {} as any,
      apiFetch: mocks.apiFetch,
      appUser: { uid: 'u1' },
      selectedModules: { sales: true, finance: true },
      extraSeats: extraState,
      setExtraSeats,
      seatStatus: seatStatus as any,
      setAiTokenAmount: vi.fn(),
      setIsChargingTokens: vi.fn(),
      subscriptionTotal: { appliedCredits: 0, finalPrice: 10000, invalid: false },
      t: (k: string) => k,
    });

    // unitPrice > 0 인 sales 모듈 부족 시: extraSeats 자동 조정
    mocks.apiFetch.mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: vi.fn().mockResolvedValue({ error: 'SEAT_BELOW_ASSIGNED', module: 'sales', required: 8 }),
    });
    await actions.handleSubscribe();
    expect(setExtraSeats).toHaveBeenCalledTimes(1);
    expect(extraState.sales).toBe(3); // 8 - 5 = 3
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('배정 인원 충족을 위해 추가 인원을 조정했습니다'));

    // unitPrice === 0 인 finance 모듈 부족 시: extra 올리지 않고 경고 안내
    setExtraSeats.mockClear();
    (toast.error as any).mockClear();
    mocks.apiFetch.mockResolvedValueOnce({
      ok: false,
      status: 409,
      json: vi.fn().mockResolvedValue({ error: 'SEAT_BELOW_ASSIGNED', module: 'finance', required: 7 }),
    });
    await actions.handleSubscribe();
    expect(setExtraSeats).toHaveBeenCalledTimes(0);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('추가 인원 판매 전 — 이 모듈 배정을 2명 줄이세요'));
  });

  it('5. 크레딧 결제 fetch 실패(네트워크) 또는 503 응답 시 재클릭에 동일한 키 유지', async () => {
    const capturedKeys: string[] = [];
    mocks.apiFetch.mockImplementation(async (_url: string, opts?: any) => {
      const b = JSON.parse(opts?.body || '{}');
      if (b.idempotencyKey) capturedKeys.push(b.idempotencyKey);
      return { ok: false, status: 503, json: async () => ({ error: 'Service Unavailable' }) };
    });

    const actions = useBillingPaymentActions({
      agreePenalty: true,
      aiPricingConfig: {} as any,
      apiFetch: mocks.apiFetch,
      appUser: { uid: 'u1' },
      selectedModules: { sales: true },
      setAiTokenAmount: vi.fn(),
      setIsChargingTokens: vi.fn(),
      subscriptionTotal: { appliedCredits: 50000, finalPrice: 0, invalid: false },
      t: (k: string) => k,
    });

    await actions.handleSubscribe();
    await actions.handleSubscribe();

    expect(capturedKeys.length).toBe(2);
    expect(capturedKeys[0]).toBe(capturedKeys[1]);
  });
});
