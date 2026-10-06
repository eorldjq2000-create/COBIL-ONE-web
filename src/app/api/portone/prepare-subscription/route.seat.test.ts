import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' },
}));

describe('POST /api/portone/prepare-subscription (seat tests)', () => {
  let mockPendingSet: any, mockIdemSet: any, mockIdemGet: any;
  let mockPendingGet: any, mockTxUpdate: any, mockTx: any;
  let companyData: any, mockUsersList: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    mockPendingSet = vi.fn();
    mockIdemSet = vi.fn();
    mockIdemGet = vi.fn().mockResolvedValue({ exists: false });
    mockPendingGet = vi.fn().mockResolvedValue({ docs: [] });
    mockTxUpdate = vi.fn();
    mockUsersList = [];

    companyData = {
      subscriptionStatus: 'ACTIVE',
      subscription_revision: 3,
      invite_quota_rev: 7,
      activeModules: { core: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' } },
    };

    mockTx = {
      get: vi.fn(async (ref: any) => {
        const path = ref?._path || ref?.path || '';
        if (path.includes('IdempotencyKeys')) return mockIdemGet();
        if (path.includes('Companies')) return { exists: true, data: () => companyData };
        if (path.includes('PendingPayments')) {
          return { exists: true, data: () => ({ status: 'PENDING', paymentId: 'prev_sub_id' }) };
        }
        return { exists: false, data: () => ({}) };
      }),
      set: vi.fn((ref: any, data: any) => {
        const path = ref?._path || ref?.path || '';
        if (path.includes('PendingPayments')) mockPendingSet(data);
        if (path.includes('IdempotencyKeys')) mockIdemSet(data);
      }),
      create: vi.fn((ref: any, data: any) => {
        const path = ref?._path || ref?.path || '';
        if (path.includes('PendingPayments')) mockPendingSet(data);
      }),
      update: mockTxUpdate,
    };

    mocks.verifyUser.mockResolvedValue({
      uid: 'master_user',
      userData: { role: 'master', company_code: 'COMP_SEAT' },
    });

    mocks.getAdminDb.mockReturnValue({
      runTransaction: vi.fn(async (cb: any) => cb(createStrictTx(mockTx))),
      collection: vi.fn((name: string) => {
        if (name === 'IdempotencyKeys') {
          return { doc: (id: string) => ({ _path: `IdempotencyKeys/${id}`, get: mockIdemGet, set: mockIdemSet }) };
        }
        if (name === 'PendingPayments') {
          return {
            doc: (id: string) => ({ _path: `PendingPayments/${id}`, set: mockPendingSet }),
            where: () => ({ get: mockPendingGet }),
          };
        }
        if (name === 'SystemConfig') {
          return {
            doc: () => ({
              get: vi.fn().mockResolvedValue({
                exists: true,
                data: () => ({ ['updatedAt']: 1700000000000, seatPriceSales: 3000, seatIncludedSales: 5 }),
              }),
            }),
          };
        }
        if (name === 'Users') {
          return { where: () => ({ get: vi.fn().mockResolvedValue({ docs: mockUsersList }) }) };
        }
        if (name === 'Companies') {
          return {
            doc: (cId: string) => ({
              _path: `Companies/${cId}`,
              get: vi.fn().mockResolvedValue({ id: cId, exists: true, data: () => companyData }),
              collection: vi.fn(() => ({
                where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
              })),
            }),
          };
        }
        return { where: () => ({ get: vi.fn().mockResolvedValue({ docs: [] }) }) };
      }),
    });
  });

  const makeReq = (body: any, key = 'idem-key-12345678') => {
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (key) headers.set('Idempotency-Key', key);
    return new NextRequest('http://localhost:3000/api/portone/prepare-subscription', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
  };

  it('클라이언트가 변조한 금액을 무시하고 서버 가격으로 계산하여 PendingPayment에 저장한다', async () => {
    const req = makeReq({
      selectedModules: { sales: true },
      extraSeats: { sales: 2 },
      amount: 100, // 위조 금액 시도
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.amount).toBe(26000);
    expect(mockPendingSet).toHaveBeenCalledTimes(1);

    const savedPending = mockPendingSet.mock.calls[0][0];
    expect(savedPending.amount).toBe(26000);
    expect(savedPending.planType).toBe('CUSTOM_MODULES');
    expect(savedPending.extra_seats).toEqual({ sales: 2 });
    expect(savedPending.seat_unit_prices).toEqual({ sales: 3000 });
    expect(savedPending.seat_amount).toBe(6000);
    expect(savedPending.pricing_version).toBe('1700000000000');
    expect(savedPending.subscription_revision).toBe(3);
    expect(savedPending.invite_quota_rev).toBe(7);
  });

  it('같은 키로 다른 본문 요청 시 409 반환 및 쓰기 0회', async () => {
    mockIdemGet.mockResolvedValue({
      exists: true,
      data: () => ({ body_hash: 'different_hash_value', payment_id: 'pay_existing_1' }),
    });

    const req = makeReq({ selectedModules: { sales: true }, extraSeats: { sales: 1 } });
    const res = await POST(req);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(mockPendingSet).toHaveBeenCalledTimes(0);
    expect(mockIdemSet).toHaveBeenCalledTimes(0);
  });

  it('다른 키로 동시 결제 진행 시 기존 건을 SUPERSEDED로 바꾸고 새로 진행 (REVIEW #6)', async () => {
    companyData.pending_payment_id = 'subscription_other_key';

    const req = makeReq({ selectedModules: { sales: true }, extraSeats: { sales: 1 } }, 'new-idem-key-87654321');
    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(mockTxUpdate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ status: 'SUPERSEDED' })
    );
    expect(mockPendingSet).toHaveBeenCalledTimes(1);
    expect(mockIdemSet).toHaveBeenCalledTimes(1);
  });

  it('구매 후 정원이 현재 배정 인원보다 적은 경우(정원 축소) 409 SEAT_BELOW_ASSIGNED 반환 및 쓰기 0회', async () => {
    mockUsersList = Array.from({ length: 7 }, (_, i) => ({
      id: `u-${i}`, data: () => ({ company_code: 'COMP_SEAT', moduleAccess: ['sales'], role: 'staff' }),
    }));

    const req = makeReq({ selectedModules: { sales: true }, extraSeats: { sales: 0 } }); // 5 capacity < 7 assigned
    const res = await POST(req);
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error).toBe('SEAT_BELOW_ASSIGNED');
    expect(mockPendingSet).toHaveBeenCalledTimes(0);
    expect(mockIdemSet).toHaveBeenCalledTimes(0); expect(mockTxUpdate).toHaveBeenCalledTimes(0);
  });

  it('extraSeats 미전송 + 정원 초과 시에도 409 SEAT_BELOW_ASSIGNED 반환 및 쓰기 0회 (5차 2번)', async () => {
    mockUsersList = Array.from({ length: 6 }, (_, i) => ({
      id: `u-${i}`, data: () => ({ company_code: 'COMP_SEAT', moduleAccess: ['sales'], role: 'staff' }),
    }));
    const res = await POST(makeReq({ selectedModules: { sales: true } }));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('SEAT_BELOW_ASSIGNED');
    expect(mockPendingSet).toHaveBeenCalledTimes(0);
    expect(mockIdemSet).toHaveBeenCalledTimes(0); expect(mockTxUpdate).toHaveBeenCalledTimes(0);
  });
});
