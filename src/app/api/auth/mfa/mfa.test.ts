import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as setupPost } from './setup/route';
import { POST as verifyAndEnrollPost } from './verify-and-enroll/route';
import { generateTotpSecret, generateTotpToken } from '@/lib/totp';
import { encryptMfaSecret, decryptMfaSecret } from '@/lib/mfaSecretCrypto';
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

  describe('mfaSecretCrypto unit test', () => {
    it('MFA Secret 암호화 및 복호화가 원문 보존을 충족해야 한다', () => {
      const plainSecret = generateTotpSecret();
      const encrypted = encryptMfaSecret(plainSecret);
      expect(encrypted).not.toBe(plainSecret);
      expect(encrypted.split(':')).toHaveLength(3);
      const decrypted = decryptMfaSecret(encrypted);
      expect(decrypted).toBe(plainSecret);
    });
  });

  describe('POST /api/auth/mfa/setup', () => {
    it('인증된 사용자에게 새로운 TOTP Secret과 otpauthUrl을 반환해야 한다', async () => {
      const req = new NextRequest('http://localhost:3000/api/auth/mfa/setup', {
        method: 'POST',
      });

      const res = await setupPost(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.secret).toHaveLength(32);
      expect(data.otpauthUrl).toContain('otpauth://totp/COBIL-ONE');
    });
  });

  describe('POST /api/auth/mfa/verify-and-enroll', () => {
    it('올바른 6자리 코드를 입력하면 Firestore에 암호화된 시크릿으로 등록되어야 한다', async () => {
      mockUserDoc.data.mockReturnValue({ mfa_enabled: false });
      const secret = generateTotpSecret();
      const currentToken = generateTotpToken(secret, Math.floor(Date.now() / 1000 / 30));

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-and-enroll', {
        method: 'POST',
        body: JSON.stringify({
          secret,
          code: currentToken,
        }),
      });

      const res = await verifyAndEnrollPost(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(mockDocRef.set).toHaveBeenCalledWith(
        expect.objectContaining({
          mfa_enabled: true,
          mfa_secret: expect.any(String),
        }),
        { merge: true }
      );

      const savedSecret = mockDocRef.set.mock.calls[0][0].mfa_secret;
      expect(savedSecret).not.toBe(secret);
      expect(decryptMfaSecret(savedSecret)).toBe(secret);
      expect(mockSecurityDocRef.set).toHaveBeenCalledWith(
        expect.objectContaining({ mfa_backup_code_hashes: expect.arrayContaining([expect.any(String)]) }),
        { merge: true }
      );
      const savedHashes = mockSecurityDocRef.set.mock.calls[0][0].mfa_backup_code_hashes;
      expect(savedHashes).toHaveLength(10);
      expect(data.backupCodes).toHaveLength(10);
    });

    it('기존 등록 사용자가 current_code 없이 재등록 시 400 에러와 set 0회여야 한다', async () => {
      mockUserDoc.data.mockReturnValue({
        mfa_enabled: true,
        mfa_secret: encryptMfaSecret(generateTotpSecret()),
      });

      const newSecret = generateTotpSecret();
      const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-and-enroll', {
        method: 'POST',
        body: JSON.stringify({
          secret: newSecret,
          code: '123456',
        }),
      });

      const res = await verifyAndEnrollPost(req);
      expect(res.status).toBe(400);
      expect(mockDocRef.set).not.toHaveBeenCalled();
    });

    it('기존 등록 사용자가 틀린 current_code로 재등록 시 400 에러와 set 0회여야 한다', async () => {
      const existingSecret = generateTotpSecret();
      mockUserDoc.data.mockReturnValue({
        mfa_enabled: true,
        mfa_secret: encryptMfaSecret(existingSecret),
      });

      const newSecret = generateTotpSecret();
      const newToken = generateTotpToken(newSecret, Math.floor(Date.now() / 1000 / 30));

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-and-enroll', {
        method: 'POST',
        body: JSON.stringify({
          secret: newSecret,
          code: newToken,
          current_code: '000000',
        }),
      });

      const res = await verifyAndEnrollPost(req);
      expect(res.status).toBe(400);
      expect(mockDocRef.set).not.toHaveBeenCalled();
    });

    it('기존 등록 사용자가 올바른 current_code로 재등록 시 200 성공해야 한다', async () => {
      const existingSecret = generateTotpSecret();
      mockUserDoc.data.mockReturnValue({
        mfa_enabled: true,
        mfa_secret: encryptMfaSecret(existingSecret),
      });
      const validCurrentToken = generateTotpToken(existingSecret, Math.floor(Date.now() / 1000 / 30));

      const newSecret = generateTotpSecret();
      const newToken = generateTotpToken(newSecret, Math.floor(Date.now() / 1000 / 30));

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-and-enroll', {
        method: 'POST',
        body: JSON.stringify({
          secret: newSecret,
          code: newToken,
          current_code: validCurrentToken,
        }),
      });

      const res = await verifyAndEnrollPost(req);
      expect(res.status).toBe(200);
      expect(mockDocRef.set).toHaveBeenCalled();
    });
  });
});
