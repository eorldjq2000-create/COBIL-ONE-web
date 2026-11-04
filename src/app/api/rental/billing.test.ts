import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './billings/route';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/subscription/apiModuleGate', () => ({
  checkCompanyModules: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: vi.fn().mockResolvedValue(true),
}));

vi.mock('@/lib/finance/monthLock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/finance/monthLock')>();
  return {
    ...actual,
    assertMonthOpen: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock('@/utils/auditLogger', () => ({
  logAuditAction: vi.fn(),
}));

describe('Rental Billing API route tests', () => {
  const store = new Map<string, any>();

  const makeDocRef = (docPath: string) => {
    const parts = docPath.split('/');
    const docId = parts[parts.length - 1];
    return {
      id: docId,
      path: docPath,
      collection: (subCol: string) => ({
        doc: (subId?: string) => makeDocRef(`${docPath}/${subCol}/${subId || 'auto_sub'}`),
        get: vi.fn().mockResolvedValue({ docs: [], size: 0 }),
      }),
    };
  };

  const mockDb = {
    collection: (col: string) => ({
      doc: (docId: string) => makeDocRef(`${col}/${docId}`),
    }),
    runTransaction: async (cb: any) => {
      const tx = {
        get: async (ref: any) => ({
          exists: store.has(ref.path),
          data: () => store.get(ref.path),
          id: ref.id,
        }),
        set: (ref: any, data: any) => store.set(ref.path, data),
        update: (ref: any, data: any) => {
          const prev = store.get(ref.path) || {};
          store.set(ref.path, { ...prev, ...data });
        },
      };
      return await cb(tx);
    },
  } as any;

  beforeEach(async () => {
    store.clear();
    const { verifyUser } = await import('@/lib/api-auth');
    (verifyUser as any).mockResolvedValue({
      uid: 'u_admin',
      userData: { company_code: 'CC1', role: 'admin', branch_uid: 'HQ' },
    });
    const { getAdminDb } = await import('@/lib/firebase-admin');
    (getAdminDb as any).mockReturnValue(mockDb);

    store.set('Companies/CC1/RentalContracts/RT-0003', {
      contract_no: 'RT-0003',
      kind: 'RENTAL',
      asset_id: 'AST-1',
      asset_name: '정수기 ×5',
      client_id: 'CLI-1',
      client_name: '한빛상사',
      start_date: '2026-01-01',
      end_date: '2027-12-31',
      monthly_fee: 150000,
      deposit: 500000,
      billing_day: 25,
      status: 'ACTIVE',
    });
  });

  it('successfully creates billing and creates voucher with 1원 일치 accounting amounts', async () => {
    const req = new NextRequest('http://localhost/api/rental/billings', {
      method: 'POST',
      body: JSON.stringify({
        contract_id: 'RT-0003',
        kind: 'RENTAL',
        billing_month: '2026-11',
        billing_date: '2026-11-25',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.billing.amount).toBe(150000);
    expect(json.billing.vat).toBe(15000);
    expect(json.billing.total_amount).toBe(165000);
    expect(json.billing.status).toBe('BILLED');
    expect(json.billing.voucher_id).toBeDefined();

    // Verify billing record in store
    const billingDoc = store.get('Companies/CC1/RentalBillings/RB-RT-0003-2026-11');
    expect(billingDoc).toBeDefined();
    expect(billingDoc.total_amount).toBe(165000);
  });

  it('rejects billing when accounting month is locked (assertMonthOpen failure)', async () => {
    const { assertMonthOpen } = await import('@/lib/finance/monthLock');
    (assertMonthOpen as any).mockRejectedValueOnce(
      new AccountingMonthLockedError('2026-11')
    );

    const req = new NextRequest('http://localhost/api/rental/billings', {
      method: 'POST',
      body: JSON.stringify({
        contract_id: 'RT-0003',
        kind: 'RENTAL',
        billing_month: '2026-11',
        billing_date: '2026-11-25',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
  });

  it('rejects duplicate billing for the same month (idempotency)', async () => {
    store.set('Companies/CC1/RentalBillings/RB-RT-0003-2026-11', {
      id: 'RB-RT-0003-2026-11',
      status: 'BILLED',
    });

    const req = new NextRequest('http://localhost/api/rental/billings', {
      method: 'POST',
      body: JSON.stringify({
        contract_id: 'RT-0003',
        kind: 'RENTAL',
        billing_month: '2026-11',
        billing_date: '2026-11-25',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
