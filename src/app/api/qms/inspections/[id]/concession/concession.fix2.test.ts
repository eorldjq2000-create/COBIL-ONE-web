import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w-1', wormHash: 'hash-1' }),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('@/lib/qms/qmsPermission', () => ({
  qmsDenied: vi.fn().mockResolvedValue(null),
  isConcessionApprover: vi.fn().mockResolvedValue(true),
}));

const makeReq = (url: string, body: any) =>
  new NextRequest(url, { method: 'POST', body: JSON.stringify(body) });

describe('concession.fix2 - REQUEST validation and 1-person company override', () => {
  let mockTx: any;
  let mockInspDoc: any;
  let mockUsersCol: any;
  let mockCompanyRef: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockTx = {
      get: vi.fn(),
      set: vi.fn(),
      update: vi.fn(),
    };

    mockInspDoc = {
      id: 'INSP-1',
      get: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
    };

    mockUsersCol = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn(),
    };

    mockCompanyRef = {
      collection: vi.fn((colName: string) => {
        if (colName === 'qms_inspection_results') {
          return { doc: vi.fn(() => mockInspDoc) };
        }
        return { doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) };
      }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((col: string) => {
        if (col === 'Companies') return { doc: vi.fn(() => mockCompanyRef) };
        if (col === 'Users') return mockUsersCol;
        return mockCompanyRef.collection(col);
      }),
      runTransaction: vi.fn(async (cb) => cb(mockTx)),
    });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: {
        company_code: 'COMP-1',
        role: 'ADMIN',
        uid: 'user-approver-1',
        user_name: '관리자',
      },
    });
  });

  it('1. action REQUEST returns 404 when inspection doc not found', async () => {
    mockInspDoc.get.mockResolvedValueOnce({ exists: false });

    const res = await POST(
      makeReq('http://localhost:3000/api/qms/inspections/INSP-NONE/concession', {
        action: 'REQUEST',
        reason: '특채 요청 사유 5자 이상',
      }),
      { params: Promise.resolve({ id: 'INSP-NONE' }) }
    );
    expect(res.status).toBe(404);
  });

  it('2. action REQUEST returns 409 NOT_CONCESSIBLE when status is not NCR_TRIGGERED or judgment is not FAIL', async () => {
    mockInspDoc.get.mockResolvedValueOnce({
      exists: true,
      data: () => ({ judgment: 'PASS', status: 'COMPLETED' }),
    });

    const res = await POST(
      makeReq('http://localhost:3000/api/qms/inspections/INSP-1/concession', {
        action: 'REQUEST',
        reason: '특채 요청 사유 5자 이상',
      }),
      { params: Promise.resolve({ id: 'INSP-1' }) }
    );
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe('NOT_CONCESSIBLE');
  });

  it('3. self approval with >1 users returns 409 SELF_APPROVAL_FORBIDDEN even if client sent single_user_override', async () => {
    // Inspector is user-approver-1 (self approval)
    mockTx.get.mockImplementation(async (ref: any) => {
      // If querying Users: return 2 users
      if (ref === mockUsersCol || ref?.where || !ref?.id) {
        return { size: 2, docs: [{ id: 'u1' }, { id: 'u2' }] };
      }
      return {
        exists: true,
        data: () => ({
          inspector_id: 'user-approver-1',
          judgment: 'FAIL',
          status: 'NCR_TRIGGERED',
        }),
      };
    });

    const res = await POST(
      makeReq('http://localhost:3000/api/qms/inspections/INSP-1/concession', {
        reason: '특채 승인 사유 10자 이상 작성 테스트입니다.',
        single_user_override: true, // Client claims override
        override_reason: '1인 회사 사유 작성',
      }),
      { params: Promise.resolve({ id: 'INSP-1' }) }
    );
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe('SELF_APPROVAL_FORBIDDEN');
    expect(mocks.logWORMEvent).not.toHaveBeenCalled();
  });

  it('4. self approval with <=1 user allows single user override and calls logWORMEvent post-commit', async () => {
    mockTx.get.mockImplementation(async (ref: any) => {
      // If querying Users: return 1 user
      if (ref === mockUsersCol || ref?.where || !ref?.id) {
        return { size: 1, docs: [{ id: 'u1' }] };
      }
      return {
        exists: true,
        data: () => ({
          inspector_id: 'user-approver-1',
          judgment: 'FAIL',
          status: 'NCR_TRIGGERED',
        }),
      };
    });

    const res = await POST(
      makeReq('http://localhost:3000/api/qms/inspections/INSP-1/concession', {
        reason: '특채 승인 사유 10자 이상 작성 테스트입니다.',
        override_reason: '1인 회사 본인 승인 사유',
      }),
      { params: Promise.resolve({ id: 'INSP-1' }) }
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
    expect(mocks.logWORMEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        targetModule: 'QMS_CONCESSION',
        targetId: 'INSP-1',
      })
    );
  });
});
