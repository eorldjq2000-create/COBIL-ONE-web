import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w-1', wormHash: 'hash-1' }),
}));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
  checkWritePermission: mocks.checkWritePermission,
}));

import { POST } from './[id]/concession/route';

const makeReq = (url: string, body?: unknown) =>
  new NextRequest(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

describe('QMS Concession Approval API Route', () => {
  let mockTx: any;
  let mockInspDoc: any;
  let mockLotDoc: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTx = { get: vi.fn(), set: vi.fn(), update: vi.fn() };

    mockInspDoc = {
      id: 'INSP-1',
      get: vi.fn(),
      update: vi.fn(),
    };

    mockLotDoc = {
      id: 'LOT-1',
      get: vi.fn(),
      update: vi.fn(),
      collection: vi.fn(() => ({
        where: vi.fn().mockReturnThis(),
        get: vi.fn().mockResolvedValue({
          empty: false,
          docs: [{ ref: { id: 'HOLD-1' }, data: () => ({ status: 'ACTIVE', hold_qty: 10 }) }],
        }),
      })),
    };

    let userCount = 2;
    const mockUsersCol = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      isUsers: true,
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((col: string) => {
        if (col === 'Users') return mockUsersCol;
        return {
          doc: vi.fn(() => ({
            collection: vi.fn((subCol: string) => ({
              doc: vi.fn((id: string) => {
                if (subCol === 'InventoryLots') return mockLotDoc;
                return mockInspDoc;
              }),
            })),
          })),
        };
      }),
      runTransaction: vi.fn(async (cb) => cb(mockTx)),
    });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-approver',
      userData: { company_code: 'COMP-1', role: 'admin', user_name: 'Approver' },
    });
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('rejects self-approval when approver is same as inspector without override', async () => {
    const inspectionData = {
      id: 'INSP-1',
      judgment: 'FAIL',
      status: 'NCR_TRIGGERED',
      inspector_id: 'user-approver',
      lot_id: 'LOT-1',
    };
    mockTx.get.mockImplementation(async (ref: any) => {
      if (ref?.isUsers || ref?.where) {
        return { size: 2, docs: [{ id: 'u1' }, { id: 'u2' }] };
      }
      return { exists: true, data: () => inspectionData };
    });

    const req = makeReq('http://localhost/api/qms/inspections/INSP-1/concession', {
      reason: '10자 이상의 타당한 특채 사유입니다.',
    });

    const res = await POST(req, { params: Promise.resolve({ id: 'INSP-1' }) });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('SELF_APPROVAL_FORBIDDEN');
  });

  it('allows 1-person company self-approval with single_user_override', async () => {
    const inspectionData = {
      id: 'INSP-1',
      judgment: 'FAIL',
      status: 'NCR_TRIGGERED',
      inspector_id: 'user-approver',
      lot_id: 'LOT-1',
    };
    mockTx.get.mockImplementation(async (ref: any) => {
      if (ref?.isUsers) {
        return { size: 1, docs: [{ id: 'u1' }] };
      }
      if (ref?.where || (typeof ref?.get === 'function' && !ref?.path && !ref?.id)) {
        return {
          empty: false,
          docs: [{ ref: { id: 'HOLD-1' }, data: () => ({ status: 'ACTIVE', hold_qty: 10 }) }],
        };
      }
      const path = String(ref?.path || '');
      if (path.includes('InventoryLots') || ref === mockLotDoc || ref?.id === 'LOT-1') {
        return { exists: true, data: () => ({ id: 'LOT-1', hold_qty: 10, quality_status: 'HELD' }) };
      }
      return { exists: true, data: () => inspectionData };
    });

    const req = makeReq('http://localhost/api/qms/inspections/INSP-1/concession', {
      reason: '10자 이상의 타당한 특채 사유입니다.',
      single_user_override: true,
      override_reason: '1인 기업 단독 검사/승인',
    });

    const res = await POST(req, { params: Promise.resolve({ id: 'INSP-1' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.effective_judgment).toBe('CONDITIONAL_PASS');
  });

  it('rejects concession on non-FAIL inspection with 409 NOT_CONCESSIBLE', async () => {
    const inspectionData = {
      id: 'INSP-1',
      judgment: 'PASS',
      status: 'RELEASED',
      inspector_id: 'other-user',
      lot_id: 'LOT-1',
    };
    mockTx.get.mockResolvedValueOnce({ exists: true, data: () => inspectionData });

    const req = makeReq('http://localhost/api/qms/inspections/INSP-1/concession', {
      reason: '10자 이상의 타당한 특채 사유입니다.',
    });

    const res = await POST(req, { params: Promise.resolve({ id: 'INSP-1' }) });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('NOT_CONCESSIBLE');
  });
});
