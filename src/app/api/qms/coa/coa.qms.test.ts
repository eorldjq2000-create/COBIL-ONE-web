import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
  checkWritePermission: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  generateDocNumber: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/counters/docCounters', () => ({ generateDocNumber: mocks.generateDocNumber }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
  checkWritePermission: mocks.checkWritePermission,
}));

import { GET, POST } from './route';

const makeReq = (url: string, method: string, body?: unknown) =>
  new NextRequest(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

describe('QMS CoA API Route', () => {
  let mockCoaDoc: any;
  let mockCoaColl: any;
  let mockInspDoc: any;
  let mockInspColl: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockCoaDoc = {
      id: 'COA-NEW',
      set: vi.fn().mockResolvedValue(undefined),
      get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ id: 'COA-NEW' }) }),
    };

    mockCoaColl = {
      doc: vi.fn(() => mockCoaDoc),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
    };

    mockInspDoc = {
      id: 'INSP-1',
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          id: 'INSP-1',
          judgment: 'PASS',
          lot_number: 'LOT-100',
          item_summary: [
            { name: '외관', type: 'PASS_FAIL', pass_count: 50, fail_count: 0, judgment: 'PASS' },
          ],
        }),
      }),
    };

    mockInspColl = {
      doc: vi.fn(() => mockInspDoc),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn((subCol: string) => {
            if (subCol === 'qms_coas') return mockCoaColl;
            return mockInspColl;
          }),
        })),
      })),
      runTransaction: vi.fn(async (cb) => {
        const tx = {
          get: vi.fn(async (ref: any) => {
            const snap = await mockCoaColl.get();
            if (!snap.empty) {
              return { exists: true, data: () => snap.docs[0].data(), id: snap.docs[0].id };
            }
            return { exists: false, id: ref?.id || 'COA_ID' };
          }),
          set: vi.fn(),
          create: vi.fn(),
        };
        return cb(tx);
      }),
    });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-qc',
      userData: { company_code: 'COMP-1', role: 'admin', user_name: 'Inspector' },
    });
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.generateDocNumber.mockResolvedValue('COA-202610-00001');
  });

  it('is idempotent: returns existing CoA if already issued for inspection_id', async () => {
    const existingCoa = {
      id: 'COA-EXISTING',
      coa_number: 'COA-202610-00001',
      inspection_id: 'INSP-1',
    };
    mockCoaColl.get.mockResolvedValueOnce({
      empty: false,
      docs: [{ id: 'COA-EXISTING', data: () => existingCoa }],
    });

    const req = makeReq('http://localhost/api/qms/coa', 'POST', {
      inspection_id: 'INSP-1',
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.idempotent).toBe(true);
    expect(body.coaId).toBe('COA-EXISTING');
    expect(mockCoaDoc.set).not.toHaveBeenCalled();
  });

  it('auto-fills test_items from inspection item_summary when omitted', async () => {
    const req = makeReq('http://localhost/api/qms/coa', 'POST', {
      inspection_id: 'INSP-1',
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.coa).toBeDefined();
    expect(body.coa.test_items).toBeDefined();
    expect(body.coa.test_items[0].name).toBe('외관');
    expect(body.coa.test_items[0].judgment).toBe('PASS');
  });

  it('rejects CoA issuance for unapproved FAIL inspection', async () => {
    mockInspDoc.get.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        id: 'INSP-FAIL',
        judgment: 'FAIL',
        effective_judgment: 'FAIL',
      }),
    });

    const req = makeReq('http://localhost/api/qms/coa', 'POST', {
      inspection_id: 'INSP-FAIL',
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('합격(PASS)');
  });

  it('allows CoA issuance for CONDITIONAL_PASS (concession)', async () => {
    mockInspDoc.get.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        id: 'INSP-COND',
        judgment: 'FAIL',
        effective_judgment: 'CONDITIONAL_PASS',
        item_summary: [{ name: '두께', judgment: 'PASS' }],
      }),
    });

    const req = makeReq('http://localhost/api/qms/coa', 'POST', {
      inspection_id: 'INSP-COND',
    });
    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.coa.final_judgment).toBe('CONDITIONAL_PASS');
  });
});
