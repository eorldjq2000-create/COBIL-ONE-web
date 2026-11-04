import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as unenrollPost } from './unenroll/route';
import { POST as backupsPost } from '@/app/api/settings/backups/route';
import { generateTotpSecret, generateTotpToken } from '@/lib/totp';
import { encryptMfaSecret } from '@/lib/mfaSecretCrypto';
import { resetMfaMocks, mockUserDoc, mockDocRef, mockSecurityDocRef } from './mfa.testHelpers';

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

  describe('POST /api/auth/mfa/unenroll', () => {
    it('이사 계정은 해제가 403 차단되어야 한다', async () => {
      mockUserDoc.data.mockReturnValue({
        rank: '이사',
        role: 'staff',
        mfa_enabled: true,
      });

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/unenroll', {
        method: 'POST',
        body: JSON.stringify({ code: '123456' }),
      });

      const res = await unenrollPost(req);
      const data = await res.json();

      expect(res.status).toBe(403);
      expect(data.success).toBe(false);
      expect(mockDocRef.update).not.toHaveBeenCalled();
    });

    it('지점장 계정은 OTP 필수라 해제가 거부되어야 한다', async () => {
      mockUserDoc.data.mockReturnValue({
        rank: '지점장',
        role: 'staff',
        mfa_enabled: true,
        mfa_secret: encryptMfaSecret('dummy-secret-32-chars-long-1234'),
      });

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/unenroll', {
        method: 'POST',
        body: JSON.stringify({ code: '123456' }),
      });

      const res = await unenrollPost(req);
      const data = await res.json();

      expect(res.status).toBe(403);
      expect(data.success).toBe(false);
      expect(mockDocRef.update).not.toHaveBeenCalled();
    });

    it('code 없이 해제 요청 시 400 에러여야 한다', async () => {
      mockUserDoc.data.mockReturnValue({
        rank: '사원',
        role: 'staff',
        mfa_enabled: true,
      });

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/unenroll', {
        method: 'POST',
        body: JSON.stringify({}),
      });

      const res = await unenrollPost(req);
      expect(res.status).toBe(400);
      expect(mockDocRef.update).not.toHaveBeenCalled();
    });

    it('틀린 code 입력 시 400 에러와 update 0회여야 한다', async () => {
      const secret = generateTotpSecret();
      mockUserDoc.data.mockReturnValue({
        rank: '사원',
        role: 'staff',
        mfa_enabled: true,
        mfa_secret: encryptMfaSecret(secret),
      });

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/unenroll', {
        method: 'POST',
        body: JSON.stringify({ code: '000000' }),
      });

      const res = await unenrollPost(req);
      expect(res.status).toBe(400);
      expect(mockDocRef.update).not.toHaveBeenCalled();
    });

    it('맞는 TOTP 코드를 입력하면 200 반환 및 백업코드가 비워져야 한다', async () => {
      const secret = generateTotpSecret();
      const token = generateTotpToken(secret, Math.floor(Date.now() / 1000 / 30));
      mockUserDoc.data.mockReturnValue({
        rank: '사원',
        role: 'staff',
        mfa_enabled: true,
        mfa_secret: encryptMfaSecret(secret),
      });

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/unenroll', {
        method: 'POST',
        body: JSON.stringify({ code: token }),
      });

      const res = await unenrollPost(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(mockDocRef.update).toHaveBeenCalledWith({
        mfa_enabled: false,
        mfa_secret: null,
        mfa_enrolled_at: null,
      });
      expect(mockSecurityDocRef.set).toHaveBeenCalledWith(
        { mfa_backup_code_hashes: [] },
        { merge: true }
      );
    });
  });

  describe('POST /api/settings/backups', () => {
    it('일반 사원은 권한 없음(403)으로 차단되고 Firestore 저장을 하지 않아야 한다', async () => {
      const req = new NextRequest('http://localhost:3000/api/settings/backups', {
        method: 'POST',
      });

      const res = await backupsPost(req);
      const data = await res.json();

      expect(res.status).toBe(403);
      expect(data.error).toBe('FORBIDDEN');
      expect(mockDocRef.set).not.toHaveBeenCalled();
    });
  });
});
