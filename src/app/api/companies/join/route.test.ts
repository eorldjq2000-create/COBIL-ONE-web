/* eslint-disable no-restricted-syntax */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    increment: vi.fn((n: number) => ({ _increment: n })),
  },
}));

import { POST } from './route';

function setupDb(getImpl: (ref: any) => any, updateMock = vi.fn(), setMock = vi.fn()) {
  const runTransaction = vi.fn(async (cb) => cb({
    get: vi.fn().mockImplementation(async (ref: any) => {
      const res = await getImpl(ref);
      if (res && (res.exists !== undefined || res.docs !== undefined)) return res;
      return { docs: [] };
    }),
    update: updateMock,
    set: setMock,
  }));
  const queryObj = {
    where: vi.fn(() => queryObj),
  };
  const colObj = {
    doc: vi.fn((id: string) => ({ id, collection: vi.fn(() => colObj) })),
    where: vi.fn(() => queryObj),
  };
  mocks.getAdminDb.mockReturnValue({
    collection: vi.fn(() => colObj),
    runTransaction,
  });
  return { updateMock, setMock, runTransaction };
}

function createReq(code: string, token?: string) {
  return new NextRequest('http://localhost:3000/api/companies/join', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: JSON.stringify({ companyCode: code, agreeTerms: true, agreePrivacy: true }),
  });
}

describe('POST /api/companies/join', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyTokenWithMfa.mockImplementation(async (req) => {
      const authHeader = req.headers?.get?.('Authorization');
      if (!authHeader?.startsWith('Bearer ')) return { error: 'Unauthorized', status: 401 };
      return { uid: 'user-1', decoded: { uid: 'user-1', email: 'user@cobil.com' }, status: 200 };
    });
  });

  it('rejects without bearer token with 401', async () => {
    const res = await POST(createReq('COMP-A'));
    expect(res.status).toBe(401);
  });

  it('OTP 미확인 사용자 → 401 MFA_REQUIRED 및 runTransaction 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      error: 'MFA_REQUIRED',
      status: 401,
    });
    const { runTransaction } = setupDb(async () => ({ exists: true, data: () => ({}) }));

    const res = await POST(createReq('COMP-CORP', 'mfa-pending-token'));
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('MFA_REQUIRED');
    expect(runTransaction).not.toHaveBeenCalled();
  });

  it('rejects joining a PERSONAL plan company', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'user-1', decoded: { uid: 'user-1', email: 'user@cobil.com' }, status: 200 });
    setupDb(async (ref: any) => {
      if (ref.id === 'COMP-PERSONAL') {
        return { exists: true, data: () => ({ planType: 'PERSONAL', company_name: 'Solo Corp' }) };
      }
      return { exists: true, data: () => ({}) };
    });

    const res = await POST(createReq('COMP-PERSONAL', 'valid-token'));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('개인용 체험판');
  });

  it('allows joining valid enterprise company and sets user to pending approval', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'user-1', decoded: { uid: 'user-1', email: 'user@cobil.com' }, status: 200 });
    const { setMock } = setupDb(async (ref: any) => {
      if (ref.id === 'COMP-CORP') {
        return { exists: true, data: () => ({ planType: 'COMPANY_15', company_name: 'Corp Inc', is_blocked: false, currentStaffCount: 5 }) };
      }
      return { exists: true, data: () => ({}) };
    });

    const res = await POST(createReq('comp-corp', 'valid-token'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.companyName).toBe('Corp Inc');
    expect(setMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        company_code: 'COMP-CORP',
        is_approved: false,
        rank: '사원',
        custom_permissions: {},
        branch: null,
        branch_id: null,
        permission_level: 1,
      }),
      { merge: true }
    );
  });

  it('resets rank to 사원, custom_permissions to {}, branch to null for users having previous master/branch data', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'user-master-prev', decoded: { uid: 'user-master-prev', email: 'p@e.com', name: '홍길동' }, status: 200 });
    const { setMock } = setupDb(async (ref: any) => {
      if (ref.id === 'user-master-prev') {
        return { exists: true, data: () => ({ rank: '대표', custom_permissions: { canViewAllPayroll: true }, branch: '부산', branch_id: 'b-1', email: 'p@e.com', user_name: '홍길동' }) };
      }
      if (ref.id === 'COMP-NEW') {
        return { exists: true, data: () => ({ planType: 'COMPANY_15', company_name: 'New Corp', is_blocked: false, currentStaffCount: 2 }) };
      }
      return { exists: true, data: () => ({}) };
    });

    const res = await POST(createReq('COMP-NEW', 'valid-token'));
    expect(res.status).toBe(200);
    expect(setMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        company_code: 'COMP-NEW',
        role: 'staff',
        rank: '사원',
        custom_permissions: {},
        branch: null,
        branch_id: null,
        permission_level: 1,
        is_approved: false,
      }),
      { merge: true }
    );
  });

  it('rejects joining a DELETED company with 404 and does 0 writes', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({ uid: 'user-1', decoded: { uid: 'user-1', email: 'user@cobil.com' }, status: 200 });
    const { updateMock, setMock } = setupDb(async (ref: any) => {
      if (ref.id === 'COMP-DELETED') {
        return { exists: true, data: () => ({ status: 'DELETED', deleted_at: new Date(), company_name: 'Closed Corp' }) };
      }
      return { exists: true, data: () => ({}) };
    });

    const res = await POST(createReq('COMP-DELETED', 'valid-token'));
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toContain('유효하지 않은 회사 코드입니다');
    expect(updateMock).not.toHaveBeenCalled();
    expect(setMock).not.toHaveBeenCalled();
  });
});
