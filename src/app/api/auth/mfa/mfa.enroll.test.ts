import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as verifyAndEnrollPost } from './verify-and-enroll/route';
import { generateTotpSecret, generateTotpToken } from '@/lib/totp';
import { resetMfaMocks, mockDocRef, mockAuthUser, mockGetUser, mockSetCustomUserClaims } from './mfa.testHelpers';

process.env.MFA_ENCRYPTION_SECRET = '01234567890123456789012345678901';

// vi.mock 은 파일마다 끌어올려지므로 여기 둔다. 목 객체·팩토리 본문은 ./mfa.testHelpers
vi.mock('@/lib/firebase-admin', async () => (await import('./mfa.testHelpers')).firebaseAdminModule());
vi.mock('firebase-admin/auth', async () => (await import('./mfa.testHelpers')).firebaseAuthModule());
vi.mock('@/lib/totp', async (importOriginal) =>
  (await import('./mfa.testHelpers')).totpModule(await importOriginal<typeof import('@/lib/totp')>()));
vi.mock('@/lib/api-auth', async (importOriginal) =>
  (await import('./mfa.testHelpers')).apiAuthModule(await importOriginal<typeof import('@/lib/api-auth')>()));

describe('Custom TOTP MFA API Routes (100% Free)', () => {
  beforeEach(() => {
    resetMfaMocks(generateTotpToken);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('POST /api/auth/mfa/verify-and-enroll', () => {
    it('잘못된 코드를 입력하면 400 에러를 반환해야 한다', async () => {
      const secret = generateTotpSecret();
      const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-and-enroll', {
        method: 'POST',
        body: JSON.stringify({
          secret,
          code: '999999',
        }),
      });

      const res = await verifyAndEnrollPost(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.success).toBe(false);
      expect(mockDocRef.set).not.toHaveBeenCalled();
    });

    it('5회 초과 요청 시 Rate Limit 429 에러가 발동해야 한다', async () => {
      const secret = generateTotpSecret();
      const fixedUid = 'rate-limit-enroll-uid';
      mockAuthUser.uid = fixedUid;

      for (let i = 0; i < 5; i++) {
        const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-and-enroll', {
          method: 'POST',
          body: JSON.stringify({ secret, code: '000000' }),
        });
        await verifyAndEnrollPost(req);
      }

      const req6 = new NextRequest('http://localhost:3000/api/auth/mfa/verify-and-enroll', {
        method: 'POST',
        body: JSON.stringify({ secret, code: '000000' }),
      });
      const res6 = await verifyAndEnrollPost(req6);
      expect(res6.status).toBe(429);
    });

    it('등록 성공 시 setCustomUserClaims 1회 및 기존 claims 보존, refreshToken: true여야 한다', async () => {
      mockGetUser.mockResolvedValue({
        customClaims: { branch: 'HQ', rankWeight: 90 },
      });
      mockAuthUser.decoded = { auth_time: 1711000000 };

      const secret = generateTotpSecret();
      const validToken = generateTotpToken(secret, Math.floor(Date.now() / 1000 / 30));

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-and-enroll', {
        method: 'POST',
        body: JSON.stringify({
          secret,
          code: validToken,
        }),
      });

      const res = await verifyAndEnrollPost(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.refreshToken).toBe(true);
      expect(mockSetCustomUserClaims).toHaveBeenCalledTimes(1);
      expect(mockSetCustomUserClaims).toHaveBeenCalledWith(mockAuthUser.uid, {
        branch: 'HQ',
        rankWeight: 90,
        mfa_auth_time: 1711000000,
      });
    });

    it('등록 시 auth_time이 없으면 400 에러와 setCustomUserClaims 0회여야 한다', async () => {
      mockAuthUser.decoded = {};

      const secret = generateTotpSecret();
      const validToken = generateTotpToken(secret, Math.floor(Date.now() / 1000 / 30));

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-and-enroll', {
        method: 'POST',
        body: JSON.stringify({
          secret,
          code: validToken,
        }),
      });

      const res = await verifyAndEnrollPost(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.success).toBe(false);
      expect(mockSetCustomUserClaims).not.toHaveBeenCalled();
    });
  });
});
