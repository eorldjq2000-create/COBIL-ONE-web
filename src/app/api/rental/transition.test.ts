import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './contracts/[id]/transition/route';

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

vi.mock('@/utils/auditLogger', () => ({
  logAuditAction: vi.fn(),
}));

describe('Rental Transition API route tests', () => {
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

    // Initial contract and asset setup
    store.set('Companies/CC1/RentalContracts/RT-100', {
      contract_no: 'RT-0001',
      kind: 'RENTAL',
      asset_id: 'FA-100',
      asset_name: '정수기 ×5',
      client_id: 'CLI-1',
      client_name: '한빛상사',
      status: 'RETURN_REQUESTED',
      monthly_fee: 150000,
      deposit: 500000,
      billing_day: 25,
    });

    store.set('Companies/CC1/FixedAssets/FA-100', {
      name: '정수기 ×5',
      rental_status: 'RENTED',
    });
  });

  it('successfully transitions from RETURN_REQUESTED to RETURNED and restores asset status', async () => {
    const req = new NextRequest('http://localhost/api/rental/contracts/RT-100/transition', {
      method: 'POST',
      body: JSON.stringify({
        kind: 'RENTAL',
        new_status: 'RETURNED',
        note: '정상 회수 검수 완료',
      }),
    });

    const res = await POST(req, { params: Promise.resolve({ id: 'RT-100' }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.contract.status).toBe('RETURNED');

    // Verify linked asset was restored to AVAILABLE
    const asset = store.get('Companies/CC1/FixedAssets/FA-100');
    expect(asset.rental_status).toBe('AVAILABLE');
  });

  it('rejects invalid state transition (e.g. RETURNED -> ACTIVE) with error', async () => {
    store.set('Companies/CC1/RentalContracts/RT-100', {
      ...store.get('Companies/CC1/RentalContracts/RT-100'),
      status: 'RETURNED',
    });

    const req = new NextRequest('http://localhost/api/rental/contracts/RT-100/transition', {
      method: 'POST',
      body: JSON.stringify({
        kind: 'RENTAL',
        new_status: 'ACTIVE',
      }),
    });

    const res = await POST(req, { params: Promise.resolve({ id: 'RT-100' }) });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});
