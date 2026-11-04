import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as verifyLoginPost } from './verify-login/route';
import { generateTotpToken } from '@/lib/totp';
import { encryptMfaSecret } from '@/lib/mfaSecretCrypto';
import { resetMfaMocks, mockUserDoc, mockAuthUser, mockGetUser, mockSetCustomUserClaims } from './mfa.testHelpers';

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

  describe('POST /api/auth/mfa/verify-login', () => {
    it('로그인 시 올바른 6자리 코드를 입력하면 성공해야 한다 (setCustomUserClaims 1회 및 claims 보존, refreshToken: true)', async () => {
      mockGetUser.mockResolvedValue({
        customClaims: { branch: 'HQ', rankWeight: 70 },
      });
      mockAuthUser.decoded = { auth_time: 1711000000 };

      mockUserDoc.data.mockReturnValue({
        mfa_enabled: true,
        mfa_secret: encryptMfaSecret('dummy-secret-32-chars-long-1234'),
      });

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-login', {
        method: 'POST',
        body: JSON.stringify({
          code: '123456',
        }),
      });

      const res = await verifyLoginPost(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.verified).toBe(true);
      expect(data.refreshToken).toBe(true);
      expect(mockSetCustomUserClaims).toHaveBeenCalledTimes(1);
      expect(mockSetCustomUserClaims).toHaveBeenCalledWith(mockAuthUser.uid, {
        branch: 'HQ',
        rankWeight: 70,
        mfa_auth_time: 1711000000,
      });
    });

    it('로그인 시 잘못된 코드를 입력하면 400 에러와 setCustomUserClaims 0회여야 한다', async () => {
      mockUserDoc.data.mockReturnValue({
        mfa_enabled: true,
        mfa_secret: encryptMfaSecret('dummy-secret-32-chars-long-1234'),
      });

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-login', {
        method: 'POST',
        body: JSON.stringify({
          code: '000000',
        }),
      });

      const res = await verifyLoginPost(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.success).toBe(false);
      expect(mockSetCustomUserClaims).not.toHaveBeenCalled();
    });

    it('5회 초과 요청 시 Rate Limit 429 에러가 발동해야 한다', async () => {
      const fixedUid = 'rate-limit-login-uid';
      mockAuthUser.uid = fixedUid;
      mockUserDoc.data.mockReturnValue({
        mfa_enabled: true,
        mfa_secret: encryptMfaSecret('dummy-secret-32-chars-long-1234'),
      });

      for (let i = 0; i < 5; i++) {
        const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-login', {
          method: 'POST',
          body: JSON.stringify({ code: '000000' }),
        });
        await verifyLoginPost(req);
      }

      const req6 = new NextRequest('http://localhost:3000/api/auth/mfa/verify-login', {
        method: 'POST',
        body: JSON.stringify({ code: '000000' }),
      });
      const res6 = await verifyLoginPost(req6);
      expect(res6.status).toBe(429);
      expect(mockSetCustomUserClaims).not.toHaveBeenCalled();
    });

    it('로그인 시 auth_time이 없으면 400 에러와 setCustomUserClaims 0회여야 한다', async () => {
      mockAuthUser.decoded = {};
      mockUserDoc.data.mockReturnValue({
        mfa_enabled: true,
        mfa_secret: encryptMfaSecret('dummy-secret-32-chars-long-1234'),
      });

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-login', {
        method: 'POST',
        body: JSON.stringify({
          code: '123456',
        }),
      });

      const res = await verifyLoginPost(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.success).toBe(false);
      expect(mockSetCustomUserClaims).not.toHaveBeenCalled();
    });
  });
});
