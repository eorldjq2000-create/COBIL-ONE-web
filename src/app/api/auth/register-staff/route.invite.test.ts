import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(), getAdminDb: vi.fn(), checkRateLimit: vi.fn(), acceptStaffInvite: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    increment: vi.fn((n: number) => ({ _increment: n })),
  },
}));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/services/hr/acceptStaffInvite', async () => {
  const actual = await vi.importActual<typeof import('@/services/hr/acceptStaffInvite')>('@/services/hr/acceptStaffInvite');
  return { ...actual, acceptStaffInvite: mocks.acceptStaffInvite };
});

import { POST } from './route';
import { StaffInviteError } from '@/services/hr/acceptStaffInvite';

describe('POST /api/auth/register-staff - Invite Code integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockResolvedValue({ success: true });
  });

  it('registers staff with roster values and pre-approved when valid invite_code provided', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'invite-uid-1', email: 'invitee@cobil.kr' });
    mocks.acceptStaffInvite.mockResolvedValue({
      inviteId: 'inv-doc-1', user_name: '명부이름', rank: '과장', department: '기획팀',
      join_date: '2026-01-15', employee_id: 'EMP-999', phone: '01099998888', branch: '강남본점', permission_level: 4,
    });

    const setMock = vi.fn();
    const queryMock = { where: vi.fn(() => queryMock) };
    const colMock = {
      doc: vi.fn((id: string) => ({ id, collection: vi.fn(() => colMock) })),
      where: vi.fn(() => queryMock),
    };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => colMock),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn().mockImplementation(async (ref: { id?: string }) => {
          if (ref?.id === 'COMP-INV') return { exists: true, data: () => ({ company_name: 'Invite Corp', planType: 'COMPANY_15', currentStaffCount: 5 }) };
          if (ref?.id) return { exists: false };
          return { docs: [] };
        }),
        set: setMock, update: vi.fn(),
      })),
    });

    const res = await POST(new NextRequest('http://localhost:3000/api/auth/register-staff', {
      method: 'POST', headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ company_code: 'comp-inv', userName: '공격자이름', role: 'master', invite_code: 'ABCD-EFGH-JKL2', agreeTerms: true, agreePrivacy: true }),
    }));

    expect(res.status).toBe(200);
    expect(setMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({
      user_name: '명부이름', role: 'staff', rank: '과장', is_approved: true, invited_via: 'inv-doc-1',
    }));
  });

  it('returns 429 when rate limit is exceeded on invite registration', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'spam-uid', email: 'spam@cobil.kr' });
    mocks.checkRateLimit.mockResolvedValue({ success: false });

    const res = await POST(new NextRequest('http://localhost:3000/api/auth/register-staff', {
      method: 'POST', headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ company_code: 'COMP-A', userName: '스팸유저', invite_code: 'ABCD-EFGH-JKL2', agreeTerms: true, agreePrivacy: true }),
    }));

    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe('RATE_LIMITED');
  });

  it('returns 400 INVALID_INVITE when acceptStaffInvite throws StaffInviteError', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'uid-err', email: 'err@cobil.kr' });
    mocks.acceptStaffInvite.mockRejectedValue(new StaffInviteError('유효하지 않은 초대 코드입니다.', 'INVALID_INVITE', 400));

    const queryMock = { where: vi.fn(() => queryMock) };
    const colMock = {
      doc: vi.fn((id: string) => ({ id, collection: vi.fn(() => colMock) })),
      where: vi.fn(() => queryMock),
    };
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => colMock),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn().mockImplementation(async (ref: { id?: string }) => {
          if (ref?.id === 'COMP-A') return { exists: true, data: () => ({ company_name: 'Test Corp', planType: 'COMPANY_15', currentStaffCount: 2 }) };
          if (ref?.id) return { exists: false };
          return { docs: [] };
        }),
        set: vi.fn(), update: vi.fn(),
      })),
    });

    const res = await POST(new NextRequest('http://localhost:3000/api/auth/register-staff', {
      method: 'POST', headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ company_code: 'COMP-A', userName: '에러유저', invite_code: 'INVALID-CODE', agreeTerms: true, agreePrivacy: true }),
    }));

    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('INVALID_INVITE');
  });

  it('rejects regular registration with LIMIT_EXCEEDED when pending invites occupy seats', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'regular-uid', email: 'reg@cobil.kr' });
    const futureDate = new Date(Date.now() + 1000000);

    const userDocs = Array.from({ length: 13 }, (_, i) => ({
      data: () => ({ uid: `u-${i}`, status: 'ACTIVE' }),
    }));
    const inviteDocs = [
      { data: () => ({ expires_at: { toDate: () => futureDate } }) },
      { data: () => ({ expires_at: { toDate: () => futureDate } }) },
    ];

    const colMock = {
      doc: vi.fn((id: string) => ({ id, collection: vi.fn(() => colMock) })),
      where: vi.fn((field: string) => ({
        _type: field === 'company_code' ? 'users' : 'invites',
      })),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => colMock),
      runTransaction: vi.fn(async (cb) => cb({
        get: vi.fn().mockImplementation(async (ref: any) => {
          if (ref?.id === 'COMP-FULL') return { exists: true, data: () => ({ company_name: 'Full Corp', planType: 'COMPANY_15', currentStaffCount: 13 }) };
          if (ref?._type === 'users') return { docs: userDocs };
          if (ref?._type === 'invites') return { docs: inviteDocs };
          return { docs: [] };
        }),
        set: vi.fn(), update: vi.fn(),
      })),
    });

    const res = await POST(new NextRequest('http://localhost:3000/api/auth/register-staff', {
      method: 'POST', headers: { Authorization: 'Bearer valid-token' },
      body: JSON.stringify({ company_code: 'COMP-FULL', userName: '일반가입자', agreeTerms: true, agreePrivacy: true }),
    }));

    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('LIMIT_EXCEEDED');
  });
});
