import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { TERMS_VERSION, PRIVACY_VERSION } from '@/lib/legal/policyVersions';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
  checkRateLimit: vi.fn(),
  acceptStaffInvite: vi.fn(),
  getPricingConfig: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/billing/seatPolicy.server', () => ({ getPricingConfig: mocks.getPricingConfig }));
vi.mock('@/services/hr/acceptStaffInvite', () => ({
  acceptStaffInvite: mocks.acceptStaffInvite,
  StaffInviteError: class StaffInviteError extends Error {},
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: vi.fn(() => 'server-timestamp'),
    increment: vi.fn((n: number) => ({ _increment: n })),
  },
}));

import { POST } from './route';

describe('POST /api/auth/register-staff - Consent validation & audit logging (LEGAL-4)', () => {
  const setMock = vi.fn();
  const updateMock = vi.fn();
  const runTransactionMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'staff-uid-consent', email: 'staff@cobil.kr' });
    mocks.checkRateLimit.mockResolvedValue({ success: true });
    mocks.getPricingConfig.mockResolvedValue({ seatIncludedSales: 5 });

    runTransactionMock.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: { id?: string }) => {
          if (ref?.id === 'COMP-CONSENT') {
            return {
              exists: true,
              data: () => ({ company_name: 'Consent Corp', planType: 'COMPANY_15', currentStaffCount: 2 }),
            };
          }
          if (ref?.id) return { exists: false };
          return { docs: [] };
        }),
        set: setMock,
        update: updateMock,
      };
      return await cb(transaction);
    });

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

  const sendRequest = (body: Record<string, unknown>) => {
    return POST(
      new NextRequest('http://localhost:3000/api/auth/register-staff', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
  };

  const expectConsentMissing = async (body: Record<string, unknown>) => {
    const res = await sendRequest(body);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('REQUIRED_CONSENT_MISSING');
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
    expect(updateMock).toHaveBeenCalledTimes(0);
  };

  it('rejects when agreeTerms is missing with 400 REQUIRED_CONSENT_MISSING and 0 DB operations', async () => {
    await expectConsentMissing({ company_code: 'COMP-CONSENT', userName: 'Staff Kim', agreePrivacy: true });
  });

  it('rejects when agreeTerms is false with 400 REQUIRED_CONSENT_MISSING and 0 DB operations', async () => {
    await expectConsentMissing({ company_code: 'COMP-CONSENT', userName: 'Staff Kim', agreeTerms: false, agreePrivacy: true });
  });

  it('rejects when agreeTerms is string "true" with 400 REQUIRED_CONSENT_MISSING and 0 DB operations', async () => {
    await expectConsentMissing({ company_code: 'COMP-CONSENT', userName: 'Staff Kim', agreeTerms: 'true', agreePrivacy: true });
  });

  it('rejects when agreePrivacy is missing with 400 REQUIRED_CONSENT_MISSING and 0 DB writes', async () => {
    await expectConsentMissing({ company_code: 'COMP-CONSENT', userName: 'Staff Kim', agreeTerms: true });
  });

  it('rejects when agreePrivacy is false with 400 REQUIRED_CONSENT_MISSING and 0 DB writes', async () => {
    await expectConsentMissing({ company_code: 'COMP-CONSENT', userName: 'Staff Kim', agreeTerms: true, agreePrivacy: false });
  });

  it('rejects when agreePrivacy is string "true" with 400 REQUIRED_CONSENT_MISSING and 0 DB writes', async () => {
    await expectConsentMissing({ company_code: 'COMP-CONSENT', userName: 'Staff Kim', agreeTerms: true, agreePrivacy: 'true' });
  });

  it('persists terms and privacy consent for direct registration when both are true', async () => {
    const res = await sendRequest({
      company_code: 'COMP-CONSENT',
      userName: 'Direct Staff',
      agreeTerms: true,
      agreePrivacy: true,
      agreeMarketing: false,
    });

    expect(res.status).toBe(200);
    expect(runTransactionMock).toHaveBeenCalledTimes(1);

    const userSetCall = setMock.mock.calls.find((call) => {
      const data = call[1] as Record<string, unknown> | undefined;
      return data?.role === 'staff' && data?.user_name === 'Direct Staff';
    });

    expect(userSetCall).toBeDefined();
    const userData = userSetCall![1] as Record<string, unknown>;
    expect(userData.terms_agreed_at).toBeInstanceOf(Date);
    expect(userData.terms_version).toBe(TERMS_VERSION);
    expect(userData.terms_version).toBe('2026-10-04');
    expect(userData.privacy_agreed_at).toBeInstanceOf(Date);
    expect(userData.privacy_version).toBe(PRIVACY_VERSION);
    expect(userData.privacy_version).toBe('2026-10-04');
  });

  it('persists terms and privacy consent for invite-based registration when both are true', async () => {
    mocks.acceptStaffInvite.mockResolvedValue({
      inviteId: 'inv-consent-1',
      user_name: 'Invited Staff',
      rank: '대리',
      department: '운영팀',
      join_date: '2026-10-04',
      employee_id: 'EMP-001',
      phone: '010-1234-5678',
      branch: '본사',
      permission_level: 2,
    });

    const res = await sendRequest({
      company_code: 'COMP-CONSENT',
      userName: 'Invited Staff',
      invite_code: 'INV-VALID-CODE',
      agreeTerms: true,
      agreePrivacy: true,
      agreeMarketing: true,
    });

    expect(res.status).toBe(200);
    expect(runTransactionMock).toHaveBeenCalledTimes(1);

    const userSetCall = setMock.mock.calls.find((call) => {
      const data = call[1] as Record<string, unknown> | undefined;
      return data?.role === 'staff' && data?.invited_via === 'inv-consent-1';
    });

    expect(userSetCall).toBeDefined();
    const userData = userSetCall![1] as Record<string, unknown>;
    expect(userData.terms_agreed_at).toBeInstanceOf(Date);
    expect(userData.terms_version).toBe(TERMS_VERSION);
    expect(userData.terms_version).toBe('2026-10-04');
    expect(userData.privacy_agreed_at).toBeInstanceOf(Date);
    expect(userData.privacy_version).toBe(PRIVACY_VERSION);
    expect(userData.privacy_version).toBe('2026-10-04');
  });
});
