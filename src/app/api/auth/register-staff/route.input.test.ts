import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
  checkRateLimit: vi.fn(),
  acceptStaffInvite: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({
  verifyFirebaseIdToken: mocks.verifyFirebaseIdToken,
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
vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
}));
vi.mock('@/services/hr/acceptStaffInvite', () => ({
  acceptStaffInvite: mocks.acceptStaffInvite,
  StaffInviteError: class StaffInviteError extends Error {
    code: string;
    status: number;
    constructor(msg: string, code: string, status = 400) {
      super(msg);
      this.code = code;
      this.status = status;
    }
  },
}));

import { POST } from './route';

describe('POST /api/auth/register-staff - Input Validation (Zod)', () => {
  let runTransactionMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'user-input-test',
      email: 'tester@cobil.kr',
    });
    runTransactionMock = vi.fn();
    const queryMock = { where: vi.fn(() => queryMock) };
    const colMock = {
      doc: vi.fn((id: string) => ({ id, collection: vi.fn(() => colMock) })),
      where: vi.fn(() => queryMock),
    };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => colMock),
      runTransaction: runTransactionMock,
    });
  });

  const sendRequest = (body: unknown) => {
    return POST(
      new NextRequest('http://localhost:3000/api/auth/register-staff', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-auth-token' },
        body: JSON.stringify(body),
      })
    );
  };

  it('rejects missing company_code with 400 INVALID_INPUT and 0 writes', async () => {
    const res = await sendRequest({ userName: '홍길동', agreeTerms: true, agreePrivacy: true });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
  });

  it('rejects empty string company_code with 400 INVALID_INPUT and 0 writes', async () => {
    const res = await sendRequest({ company_code: '', userName: '홍길동', agreeTerms: true, agreePrivacy: true });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
  });

  it('rejects non-string company_code with 400 INVALID_INPUT and 0 writes', async () => {
    const res = await sendRequest({ company_code: 12345, userName: '홍길동', agreeTerms: true, agreePrivacy: true });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
  });

  it('rejects missing userName with 400 INVALID_INPUT and 0 writes', async () => {
    const res = await sendRequest({ company_code: 'COMP-A', agreeTerms: true, agreePrivacy: true });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
  });

  it('rejects non-string userName with 400 INVALID_INPUT and 0 writes', async () => {
    const res = await sendRequest({ company_code: 'COMP-A', userName: { name: '홍길동' }, agreeTerms: true, agreePrivacy: true });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
  });

  it('rejects non-string invite_code with 400 INVALID_INPUT and 0 writes', async () => {
    const res = await sendRequest({
      company_code: 'COMP-A',
      userName: '홍길동',
      invite_code: 987654321,
      agreeTerms: true,
      agreePrivacy: true,
    });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
  });

  it('rejects invite_code exceeding 20 characters with 400 INVALID_INPUT and 0 writes', async () => {
    const res = await sendRequest({
      company_code: 'COMP-A',
      userName: '홍길동',
      invite_code: '123456789012345678901',
      agreeTerms: true,
      agreePrivacy: true,
    });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
  });

  it('accepts valid invite_code up to 20 characters and proceeds past input validation', async () => {
    mocks.checkRateLimit.mockResolvedValue({ success: true });
    mocks.acceptStaffInvite.mockResolvedValue({
      inviteId: 'inv-valid',
      user_name: '홍길동',
      rank: '사원',
      department: null,
      join_date: null,
      employee_id: null,
      phone: null,
      branch: null,
      permission_level: 1,
    });

    runTransactionMock.mockImplementation(async (cb) => {
      const tx = {
        get: vi.fn().mockImplementation(async (ref: { id?: string }) => {
          if (ref?.id === 'COMP-A') {
            return {
              exists: true,
              data: () => ({ planType: 'COMPANY_15', currentStaffCount: 1 }),
            };
          }
          if (ref?.id) return { exists: false };
          return { docs: [] };
        }),
        set: vi.fn(),
        update: vi.fn(),
      };
      return await cb(tx);
    });

    const res = await sendRequest({
      company_code: 'COMP-A',
      userName: '홍길동',
      invite_code: 'ABCD-EFGH-JKL2',
      agreeTerms: true,
      agreePrivacy: true,
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(runTransactionMock).toHaveBeenCalledTimes(1);
  });
});
