import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { DPA_VERSION } from '@/lib/legal/policyVersions';
import { DPA_TEXT } from '@/lib/legal/dpaText';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({
  verifyFirebaseIdToken: mocks.verifyFirebaseIdToken,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('DPA1 - Data Processing Agreement Tests', () => {
  const setMock = vi.fn();
  const updateMock = vi.fn();
  const runTransactionMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'master-uid-dpa', email: 'master@cobil.kr' });

    runTransactionMock.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
      const transaction = {
        get: vi.fn().mockResolvedValue({ exists: false }),
        set: setMock,
        update: updateMock,
      };
      return await cb(transaction);
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn((id: string) => ({
          id,
          collection: vi.fn(() => ({ doc: vi.fn((subId: string) => ({ id: subId })) })),
        })),
      })),
      runTransaction: runTransactionMock,
    });
  });

  const sendRequest = (body: Record<string, unknown>) => {
    return POST(
      new NextRequest('http://localhost:3000/api/auth/register-master', {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-token', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
  };

  describe('1. DPA_TEXT content verification', () => {
    it('satisfies all DPA text integrity conditions', () => {
      const placeholderPattern = /\[[^\]]*(기재|확인|교체|초안)[^\]]*\]/;
      expect(DPA_TEXT).not.toMatch(placeholderPattern);
      expect(DPA_TEXT).not.toContain('<!--');
      expect(DPA_TEXT).not.toContain('교육을 합니다');
      expect(DPA_TEXT).toContain('cobilone.cobil.kr/ko/privacy');
      expect(DPA_TEXT).toContain('제1조');
      expect(DPA_VERSION).toBe('2026-10-06');
    });
  });

  describe('2. agreeDpa validation (rejection without DB write)', () => {
    it('rejects when agreeDpa is missing with 400 REQUIRED_CONSENT_MISSING and 0 DB operations', async () => {
      const res = await sendRequest({
        companyName: 'Corp A',
        userName: 'Master',
        agreeTerms: true,
        agreePrivacy: true,
      });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toBe('REQUIRED_CONSENT_MISSING');
      expect(runTransactionMock).toHaveBeenCalledTimes(0);
      expect(setMock).toHaveBeenCalledTimes(0);
      expect(updateMock).toHaveBeenCalledTimes(0);
    });

    it('rejects when agreeDpa is false with 400 REQUIRED_CONSENT_MISSING and 0 DB operations', async () => {
      const res = await sendRequest({
        companyName: 'Corp A',
        userName: 'Master',
        agreeTerms: true,
        agreePrivacy: true,
        agreeDpa: false,
      });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toBe('REQUIRED_CONSENT_MISSING');
      expect(runTransactionMock).toHaveBeenCalledTimes(0);
      expect(setMock).toHaveBeenCalledTimes(0);
    });

    it('rejects when agreeDpa is string "true" with 400 REQUIRED_CONSENT_MISSING and 0 DB operations', async () => {
      const res = await sendRequest({
        companyName: 'Corp A',
        userName: 'Master',
        agreeTerms: true,
        agreePrivacy: true,
        agreeDpa: 'true',
      });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toBe('REQUIRED_CONSENT_MISSING');
      expect(runTransactionMock).toHaveBeenCalledTimes(0);
      expect(setMock).toHaveBeenCalledTimes(0);
    });
  });

  describe('3. agreeDpa persistence in Users and Companies documents', () => {
    it('persists dpa_agreed_at and dpa_version in both Users and Companies when true', async () => {
      const res = await sendRequest({
        companyName: 'DPA Master Corp',
        userName: 'Master CEO',
        agreeTerms: true,
        agreePrivacy: true,
        agreeDpa: true,
        agreeMarketing: false,
      });

      expect(res.status).toBe(200);
      expect(runTransactionMock).toHaveBeenCalledTimes(1);

      // Verify Users document
      const userSetCall = setMock.mock.calls.find((call) => {
        const data = call[1] as Record<string, unknown> | undefined;
        return data?.role === 'master';
      });
      expect(userSetCall).toBeDefined();
      const userData = userSetCall![1] as Record<string, unknown>;
      expect(userData.dpa_agreed_at).toBeInstanceOf(Date);
      expect(userData.dpa_version).toBe('2026-10-06');
      expect(userData.dpa_version).toBe(DPA_VERSION);

      // Verify Companies document
      const companySetCall = setMock.mock.calls.find((call) => {
        const data = call[1] as Record<string, unknown> | undefined;
        return data?.company_name === 'DPA Master Corp';
      });
      expect(companySetCall).toBeDefined();
      const companyData = companySetCall![1] as Record<string, unknown>;
      expect(companyData.dpa_agreed_at).toBeInstanceOf(Date);
      expect(companyData.dpa_version).toBe('2026-10-06');
      expect(companyData.dpa_version).toBe(DPA_VERSION);
    });
  });
});
