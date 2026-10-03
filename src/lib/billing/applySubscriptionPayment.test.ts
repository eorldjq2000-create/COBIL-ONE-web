import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStrictTx } from './testing/strictTx';

const mocks = vi.hoisted(() => ({
  loadSeatState: vi.fn(),
}));

vi.mock('@/lib/billing/seatPolicy.server', () => ({
  loadSeatState: mocks.loadSeatState,
}));

import { applySubscriptionPayment } from './applySubscriptionPayment';

describe('applySubscriptionPayment unit tests', () => {
  let mockDb: any, mockTx: any, rawTx: any, companyData: any, pendingDocData: any, processedExists: boolean;

  beforeEach(() => {
    vi.clearAllMocks();
    processedExists = false;
    companyData = {
      subscriptionStatus: 'FREE', subscription_revision: 1,
      invite_quota_rev: 5, moduleSeats: { sales: { bonus: 2 } },
    };
    pendingDocData = { status: 'PENDING' };

    rawTx = {
      get: vi.fn(async (ref: any) => {
        const path = ref?.path || '';
        if (path.includes('PendingPayments')) return { exists: true, data: () => pendingDocData };
        if (path.includes('processedPayments')) return { exists: processedExists };
        if (path.includes('Companies')) return { id: path.split('/').pop(), exists: path.includes('COMP_A'), data: () => companyData };
        if (path.includes('Users') && typeof ref?.where === 'undefined') return { exists: true, data: () => ({ role: 'master' }) };
        if (path.includes('SystemConfig')) return { exists: true, data: () => ({ seatIncludedSales: 5, seatPriceSales: 3000 }) };
        return { docs: [] };
      }),
      set: vi.fn(),
      update: vi.fn(),
    };

    mockTx = createStrictTx(rawTx);

    mocks.loadSeatState.mockImplementation(async (tx: any, cc: string) => {
      const cleanCode = cc.trim().toUpperCase();
      const companyDoc = await tx.get({ path: `Companies/${cleanCode}` });
      const pricingDoc = await tx.get({ path: 'SystemConfig/Pricing' });
      const usersSnap = await tx.get({ path: 'Users' });
      const invitesSnap = await tx.get({ path: 'StaffInvites' });
      return {
        companyDoc: { id: cleanCode, ...companyDoc },
        companyData: companyDoc?.data ? companyDoc.data() : (companyDoc?.exists ? companyData : null),
        pricing: pricingDoc?.data ? pricingDoc.data() : { seatIncludedSales: 5, seatPriceSales: 3000 },
        users: (usersSnap.docs || []).map((d: any) => ({ ...(d.data ? d.data() : {}), uid: d.id })),
        invites: (invitesSnap.docs || []).map((d: any) => ({ ...(d.data ? d.data() : {}), id: d.id })),
      };
    });

    mockDb = {
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId: string) => ({
          id: docId, path: `${colName}/${docId}`,
          collection: vi.fn((subCol: string) => ({ doc: vi.fn((sId: string) => ({ id: sId, path: `${colName}/${docId}/${subCol}/${sId}` })) })),
        })),
        where: vi.fn(() => ({ path: colName })),
      })),
    };
  });

  it('successfully activates subscription, sets CUSTOM_MODULES, preserves bonus', async () => {
    const res = await applySubscriptionPayment({
      db: mockDb, tx: mockTx, paymentId: 'pay_1',
      pendingData: {
        company_code: 'COMP_A', uid: 'USER_1', amount: 39000, selectedModules: { sales: true },
        extra_seats: { sales: 3 }, seat_unit_prices: { sales: 3000 }, pricing_version: '1700000000000', subscription_revision: 1,
      },
      endDate: new Date('2026-11-03'),
    });

    expect(res.success).toBe(true);
    expect(rawTx.update).toHaveBeenCalled();
    const companyUpdate = rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('Companies'))[1];
    expect(companyUpdate.planType).toBe('CUSTOM_MODULES');
    expect(companyUpdate.subscriptionStatus).toBe('ACTIVE');
    expect(companyUpdate['moduleSeats.sales.extra']).toBe(3);
    expect(companyUpdate['moduleSeats.sales.extraUnitPrice']).toBe(3000);
    expect(companyUpdate['moduleSeats.sales.pricingVersion']).toBe('1700000000000');
    expect(companyUpdate.subscription_revision).toBe(2);
    expect(companyUpdate.invite_quota_rev).toBe(6);
  });

  it('prohibits activation on subscription_revision mismatch (REVIEW #6, #9)', async () => {
    const res = await applySubscriptionPayment({
      db: mockDb, tx: mockTx, paymentId: 'pay_1',
      pendingData: { company_code: 'COMP_A', uid: 'USER_1', amount: 39000, selectedModules: { sales: true }, subscription_revision: 99 },
      endDate: new Date('2026-11-03'),
    });

    expect(res.success).toBe(false);
    expect(res.code).toBe('SUBSCRIPTION_REVISION_MISMATCH');
    const pendingUpdate = rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('PendingPayments'))[1];
    expect(pendingUpdate.status).toBe('REVISION_MISMATCH_REFUND_REQUIRED');
    const companyUpdate = rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('Companies'));
    expect(companyUpdate).toBeUndefined();
  });

  it('prohibits activation when capacity < used (SEAT_BELOW_ASSIGNED, REVIEW #9)', async () => {
    rawTx.get = vi.fn(async (ref: any) => {
      const path = ref?.path || '';
      if (path.includes('processedPayments')) return { exists: false };
      if (path === 'Users') {
        const docs = Array.from({ length: 10 }, (_, i) => ({ id: `u_${i}`, data: () => ({ moduleAccess: ['sales'], status: 'ACTIVE' }) }));
        return { docs };
      }
      if (path.includes('PendingPayments')) return { exists: true, data: () => pendingDocData };
      if (path.includes('Companies')) return { exists: true, data: () => companyData };
      if (path.includes('SystemConfig')) return { exists: true, data: () => ({ seatIncludedSales: 5 }) };
      return { exists: false, docs: [] };
    });

    const res = await applySubscriptionPayment({
      db: mockDb, tx: mockTx, paymentId: 'pay_1',
      pendingData: {
        company_code: 'COMP_A', uid: 'USER_1', amount: 30000, selectedModules: { sales: true },
        extra_seats: { sales: 1 }, subscription_revision: 1,
      },
      endDate: new Date('2026-11-03'),
    });

    expect(res.success).toBe(false);
    expect(res.code).toBe('SEAT_BELOW_ASSIGNED');
    expect(res.capacity).toBe(6); expect(res.required).toBe(10);
    expect(rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('Companies'))).toBeUndefined();
  });

  it('preserves activeModules and moduleSeats on renewal (REVIEW #8)', async () => {
    companyData.planType = 'CUSTOM_MODULES';
    companyData.activeModules = { sales: { status: 'ACTIVE' } };

    const res = await applySubscriptionPayment({
      db: mockDb, tx: mockTx, paymentId: 'pay_renew_1',
      pendingData: { company_code: 'COMP_A', uid: 'USER_1', amount: 25000 },
      isRenewal: true, endDate: new Date('2026-12-03'),
    });

    expect(res.success).toBe(true);
    const companyUpdate = rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('Companies'))[1];
    expect(companyUpdate.activeModules).toBeUndefined();
    expect(companyUpdate['moduleSeats.sales.extra']).toBeUndefined();
    expect(companyUpdate.subscriptionStatus).toBe('ACTIVE');
  });

  it('throws Already processed on duplicate payment', async () => {
    processedExists = true;
    await expect(applySubscriptionPayment({
      db: mockDb, tx: mockTx, paymentId: 'pay_1',
      pendingData: { company_code: 'COMP_A', uid: 'USER_1', amount: 30000 },
      endDate: new Date(),
    })).rejects.toThrow('Already processed');
  });

  it('회사 문서 부존재(소문자 불일치) 시 COMPANY_NOT_FOUND_REFUND_REQUIRED 기록 및 실패 반환 (5차 7번)', async () => {
    const res = await applySubscriptionPayment({
      db: mockDb, tx: mockTx, paymentId: 'pay_lower',
      pendingData: { company_code: 'comp_a', uid: 'USER_1', amount: 39000, selectedModules: { sales: true } },
      endDate: new Date('2026-11-03'),
    });
    expect(res.success).toBe(false);
    expect(res.code).toBe('COMPANY_NOT_FOUND_REFUND_REQUIRED');
    const pendingUpdate = rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('PendingPayments'))[1];
    expect(pendingUpdate.status).toBe('COMPANY_NOT_FOUND_REFUND_REQUIRED');
  });

  it('대표 moduleAccess: 필드 없음이면 유지하고, 배열이면 합집합으로 추가 (5차 8번)', async () => {
    await applySubscriptionPayment({
      db: mockDb, tx: mockTx, paymentId: 'pay_m1',
      pendingData: { company_code: 'COMP_A', uid: 'USER_1', amount: 30000, selectedModules: { sales: true } },
      endDate: new Date('2026-11-03'),
    });
    const userUpdate1 = rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('Users'))[1];
    expect(userUpdate1.moduleAccess).toBeUndefined();

    rawTx.update.mockClear();
    rawTx.get = vi.fn(async (ref: any) => {
      const p = ref?.path || '';
      if (p.includes('processedPayments')) return { exists: false };
      if (p.includes('Users')) return { exists: true, data: () => ({ role: 'master', moduleAccess: ['core'] }) };
      if (p.includes('Companies')) return { exists: true, data: () => companyData };
      if (p.includes('PendingPayments')) return { exists: true, data: () => pendingDocData };
      return { exists: false, docs: [] };
    });
    await applySubscriptionPayment({
      db: mockDb, tx: createStrictTx(rawTx), paymentId: 'pay_m2',
      pendingData: { company_code: 'COMP_A', uid: 'USER_1', amount: 30000, selectedModules: { sales: true } },
      endDate: new Date('2026-11-03'),
    });
    const userUpdate2 = rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('Users'))[1];
    expect(userUpdate2.moduleAccess).toEqual(['core', 'sales']);
  });
});
