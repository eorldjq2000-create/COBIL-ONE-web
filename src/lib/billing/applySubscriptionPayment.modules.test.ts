import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createStrictTx } from './testing/strictTx';

const mocks = vi.hoisted(() => ({
  loadSeatState: vi.fn(),
}));

vi.mock('@/lib/billing/seatPolicy.server', () => ({
  loadSeatState: mocks.loadSeatState,
}));

import { applySubscriptionPayment } from './applySubscriptionPayment';

describe('applySubscriptionPayment activeModules reconciliation', () => {
  let mockDb: any, rawTx: any, mockTx: any, companyData: any;

  beforeEach(() => {
    vi.clearAllMocks();
    companyData = {
      subscriptionStatus: 'ACTIVE',
      subscription_revision: 1,
      invite_quota_rev: 1,
      activeModules: {
        core: { status: 'ACTIVE', activated_at: '2026-01-01T00:00:00.000Z' },
        scm: { status: 'ACTIVE', activated_at: '2026-01-01T00:00:00.000Z' },
        hr: { status: 'ACTIVE', activated_at: '2026-01-01T00:00:00.000Z' },
      },
    };

    rawTx = {
      get: vi.fn(async (ref: any) => {
        const path = ref?.path || '';
        if (path.includes('PendingPayments')) return { exists: true, data: () => ({ status: 'PENDING' }) };
        if (path.includes('processedPayments')) return { exists: false };
        if (path.includes('Companies')) return { id: 'COMP_A', exists: true, data: () => companyData };
        if (path.includes('Users')) return { exists: true, data: () => ({ role: 'master', moduleAccess: ['core'] }) };
        return { docs: [] };
      }),
      set: vi.fn(),
      update: vi.fn(),
    };
    mockTx = createStrictTx(rawTx);

    mocks.loadSeatState.mockImplementation(async (tx: any) => {
      const companyDoc = await tx.get({ path: 'Companies/COMP_A' });
      return {
        companyDoc: { id: 'COMP_A', ...companyDoc },
        companyData,
        pricing: {},
        users: [{ uid: 'user_master', role: 'master', moduleAccess: ['core'] }],
        invites: [],
      };
    });

    mockDb = {
      collection: (col: string) => ({
        doc: (id: string) => ({
          path: `${col}/${id}`,
          collection: (sub: string) => ({ doc: (sid: string) => ({ path: `${col}/${id}/${sub}/${sid}` }) }),
        }),
      }),
    };
  });

  it('사례 1: 만료 뒤 core 만 결제하면 scm, hr 제거되고 core 만 남는다', async () => {
    const res = await applySubscriptionPayment({
      db: mockDb,
      tx: mockTx,
      paymentId: 'pay_1',
      pendingData: { company_code: 'COMP_A', uid: 'user_master', amount: 10000, selectedModules: { core: true } },
      endDate: new Date('2026-12-31'),
    });
    expect(res.success).toBe(true);
    const compUpdateCall = rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('Companies/COMP_A'));
    expect(compUpdateCall).toBeDefined();
    const updatedActive = compUpdateCall[1].activeModules;
    expect(updatedActive.core).toBeDefined();
    expect(updatedActive.scm).toBeUndefined();
    expect(updatedActive.hr).toBeUndefined();
  });

  it('사례 2: TRIAL 상태에서 core 만 결제하면 TRIAL hr 모듈이 제거된다', async () => {
    companyData.activeModules = {
      core: { status: 'TRIAL', activated_at: '2026-01-01T00:00:00.000Z' },
      hr: { status: 'TRIAL', activated_at: '2026-01-01T00:00:00.000Z' },
    };
    const res = await applySubscriptionPayment({
      db: mockDb,
      tx: mockTx,
      paymentId: 'pay_2',
      pendingData: { company_code: 'COMP_A', uid: 'user_master', amount: 10000, selectedModules: { core: true } },
      endDate: new Date('2026-12-31'),
    });
    expect(res.success).toBe(true);
    const compUpdateCall = rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('Companies/COMP_A'));
    const updatedActive = compUpdateCall[1].activeModules;
    expect(updatedActive.core?.status).toBe('ACTIVE');
    expect(updatedActive.hr).toBeUndefined();
  });

  it('사례 3: 옵션(addon_bank) 보유 회사가 기본 모듈을 변경해도 옵션은 보존된다', async () => {
    companyData.activeModules = {
      core: { status: 'ACTIVE' },
      scm: { status: 'ACTIVE' },
      addon_bank: { status: 'ACTIVE', qty: 2 },
    };
    const res = await applySubscriptionPayment({
      db: mockDb,
      tx: mockTx,
      paymentId: 'pay_3',
      pendingData: { company_code: 'COMP_A', uid: 'user_master', amount: 20000, selectedModules: { core: true, hr: true } },
      endDate: new Date('2026-12-31'),
    });
    expect(res.success).toBe(true);
    const compUpdateCall = rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('Companies/COMP_A'));
    const updatedActive = compUpdateCall[1].activeModules;
    expect(updatedActive.core).toBeDefined();
    expect(updatedActive.hr).toBeDefined();
    expect(updatedActive.scm).toBeUndefined();
    expect(updatedActive.addon_bank).toEqual({ status: 'ACTIVE', qty: 2 });
  });

  it('사례 4: 일할 추가 결제(mid_term: true)는 기존 모듈을 보존하며 병합한다', async () => {
    companyData.activeModules = {
      core: { status: 'ACTIVE' },
    };
    const res = await applySubscriptionPayment({
      db: mockDb,
      tx: mockTx,
      paymentId: 'pay_4',
      pendingData: {
        company_code: 'COMP_A', uid: 'user_master', amount: 5000,
        selectedModules: { scm: true },
        mid_term: true,
        mid_term_end_date: new Date(Date.now() + 86400000 * 15).toISOString(),
      },
      endDate: new Date('2026-12-31'),
    });
    expect(res.success).toBe(true);
    const compUpdateCall = rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('Companies/COMP_A'));
    const updatedActive = compUpdateCall[1].activeModules;
    expect(updatedActive.core).toBeDefined();
    expect(updatedActive.scm).toBeDefined();
  });

  it('사례 5: 옵션 해지(addon_bank: false) 시 옛 옵션이 제거된다', async () => {
    companyData.activeModules = {
      core: { status: 'ACTIVE' },
      addon_bank: { status: 'ACTIVE', qty: 2 },
    };
    const res = await applySubscriptionPayment({
      db: mockDb,
      tx: mockTx,
      paymentId: 'pay_5',
      pendingData: { company_code: 'COMP_A', uid: 'user_master', amount: 10000, selectedModules: { core: true, addon_bank: false } },
      endDate: new Date('2026-12-31'),
    });
    expect(res.success).toBe(true);
    const compUpdateCall = rawTx.update.mock.calls.find((c: any) => c[0]?.path?.includes('Companies/COMP_A'));
    const updatedActive = compUpdateCall[1].activeModules;
    expect(updatedActive.core).toBeDefined();
    expect(updatedActive.addon_bank).toBeUndefined();
  });
});
