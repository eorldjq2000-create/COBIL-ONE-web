import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { cancelPortOneWithRecovery } from '@/lib/billing/refundModules';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
}));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: vi.fn(async () => ({ success: true })) }));
vi.mock('@/lib/billing/refundModules', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/billing/refundModules')>();
  return {
    ...actual,
    cancelPortOneWithRecovery: vi.fn(async () => ({ cancellationId: 'c_mock', cancelledAt: '2026-10-06T12:00:00Z' })),
  };
});

const mockBatchUpdate = vi.fn();
const mockBatchCommit = vi.fn();
let dbStore: Record<string, any> = {};

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((col: string) => ({
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn(async () => {
        const matches = Object.entries(dbStore).filter(([k]) => k.startsWith(`${col}/`));
        return {
          empty: matches.length === 0,
          docs: matches.map(([id, d]) => ({
            id: id.split('/')[1],
            data: () => d,
          })),
        };
      }),
      doc: vi.fn((id: string) => {
        const fullPath = `${col}/${id}`;
        return {
          id,
          get: vi.fn(async () => ({ exists: Boolean(dbStore[fullPath]), data: () => dbStore[fullPath] })),
          update: vi.fn(async (u: any) => { dbStore[fullPath] = { ...(dbStore[fullPath] || {}), ...u }; }),
        };
      }),
    })),
    batch: vi.fn(() => ({
      update: mockBatchUpdate.mockImplementation((ref: any, u: any) => {
        const p = ref.id ? `Companies/${ref.id}` : 'payments/p';
        dbStore[p] = { ...(dbStore[p] || {}), ...u };
      }),
      commit: mockBatchCommit.mockResolvedValue(undefined),
    })),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'MOCK_TS'),
    delete: vi.fn(() => 'MOCK_DELETE'),
    increment: vi.fn((n) => `MOCK_INC_${n}`),
  },
}));

describe('POST /api/admin/refund billing tests', () => {
  const adminSession = { uid: 'adm_1', email: 'admin@cobil.kr', role: 'ADMIN' as const, sessionToken: 'tok1', superAdmin: true };

  beforeEach(() => {
    vi.clearAllMocks();
    dbStore = {};
    (verifyAdmin as any).mockResolvedValue(adminSession);
  });

  it('1. Credit payment returns 409 and does not call PG', async () => {
    dbStore['payments/pay_credit'] = {
      payment_id: 'pay_credit', uid: 'user_1', company_code: 'comp_1',
      pay_method: 'SERVICE_CREDITS', status: 'paid',
    };

    const req = new NextRequest('http://localhost:3000/api/admin/refund', {
      method: 'POST', body: JSON.stringify({ paymentId: 'pay_credit' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('크레딧 결제');
    expect(cancelPortOneWithRecovery).toHaveBeenCalledTimes(0);
  });

  it('2. MID_TERM with added_modules (including qms) revokes only added modules and updates billing fields', async () => {
    dbStore['payments/pay_mid'] = {
      payment_id: 'pay_mid', uid: 'user_1', company_code: 'comp_1',
      charge_kind: 'MID_TERM', added_modules: ['qms'], seat_changes: { core: { from: 3, to: 10 } },
      status: 'paid', amount: 30000,
    };
    dbStore['Users/user_1'] = { company_code: 'comp_1', activeModules: { qms: { status: 'ACTIVE' } } };
    dbStore['Companies/comp_1'] = {
      activeModules: { core: { status: 'ACTIVE', paid_seats: 10 }, qms: { status: 'ACTIVE' } },
      billing: { auto_pay: true, status: 'ACTIVE', next_charge_on: '2026-11-01' },
    };

    const req = new NextRequest('http://localhost:3000/api/admin/refund', {
      method: 'POST', body: JSON.stringify({ paymentId: 'pay_mid' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    expect(mockBatchUpdate).toHaveBeenCalled();
    const calls = mockBatchUpdate.mock.calls;
    const companyUpdate = calls.find((c: any[]) => c[1]?.['billing.auto_pay'] === false)?.[1];
    expect(companyUpdate).toBeDefined();
    expect(companyUpdate['billing.auto_pay']).toBe(false);
    expect(companyUpdate['billing.status']).toBe('ENDED');
    expect(companyUpdate['billing.end_reason']).toBe('REFUNDED');
    expect(companyUpdate['billing.auto_renew']).toBe(false);
    expect(companyUpdate['activeModules.qms.status']).toBe('REFUNDED');
    expect(companyUpdate['activeModules.core.paid_seats']).toBe(3);
  });

  it('3. Regular full refund revokes and updates billing.auto_pay to false', async () => {
    dbStore['payments/pay_full'] = {
      payment_id: 'pay_full', uid: 'user_1', company_code: 'comp_1',
      purchased_modules: ['core'], status: 'paid', amount: 50000,
    };
    dbStore['Users/user_1'] = { company_code: 'comp_1' };
    dbStore['Companies/comp_1'] = {
      activeModules: { core: { status: 'ACTIVE' } },
      billing: { auto_pay: true, status: 'ACTIVE' },
    };

    const req = new NextRequest('http://localhost:3000/api/admin/refund', {
      method: 'POST', body: JSON.stringify({ paymentId: 'pay_full' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const calls = mockBatchUpdate.mock.calls;
    const companyUpdate = calls.find((c: any[]) => c[1]?.['billing.auto_pay'] === false)?.[1];
    expect(companyUpdate).toBeDefined();
    expect(companyUpdate['billing.auto_pay']).toBe(false);
    expect(companyUpdate['billing.status']).toBe('ENDED');
    expect(companyUpdate['billing.end_reason']).toBe('REFUNDED');
  });
});
