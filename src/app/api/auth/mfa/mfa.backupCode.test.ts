import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as verifyBackupCodePost } from './verify-backup-code/route';
import { generateTotpToken } from '@/lib/totp';
import { hashBackupCode } from '@/lib/mfaBackupCodes';
import { resetMfaMocks, mockSecurityDoc, mockSecurityDocRef, mockAuthUser, mockGetUser, mockSetCustomUserClaims } from './mfa.testHelpers';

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

  describe('POST /api/auth/mfa/verify-backup-code', () => {
    it('같은 백업코드를 두 번 사용하면 두 번째는 400 에러를 반환해야 한다', async () => {
      const backupCode = 'BC12345678';
      const backupHash = hashBackupCode(backupCode);

      let storedHashes = [backupHash];
      mockSecurityDoc.data.mockImplementation(() => ({
        mfa_backup_code_hashes: storedHashes,
      }));

      mockSecurityDocRef.set.mockImplementation(async (data: any) => {
        if (data.mfa_backup_code_hashes) {
          storedHashes = data.mfa_backup_code_hashes;
        }
      });

      // 1번째 호출
      const req1 = new NextRequest('http://localhost:3000/api/auth/mfa/verify-backup-code', {
        method: 'POST',
        body: JSON.stringify({ code: backupCode }),
      });
      const res1 = await verifyBackupCodePost(req1);
      expect(res1.status).toBe(200);

      // 2번째 호출 (같은 코드 재사용)
      const req2 = new NextRequest('http://localhost:3000/api/auth/mfa/verify-backup-code', {
        method: 'POST',
        body: JSON.stringify({ code: backupCode }),
      });
      const res2 = await verifyBackupCodePost(req2);
      expect(res2.status).toBe(400);
    });

    it('백업코드 인증 성공 시 setCustomUserClaims 1회 및 기존 claims 보존, refreshToken: true여야 한다', async () => {
      mockGetUser.mockResolvedValue({
        customClaims: { branch: 'BUSAN', rankWeight: 60 },
      });
      mockAuthUser.decoded = { auth_time: 1711000000 };

      const backupCode = 'BC99887766';
      const backupHash = hashBackupCode(backupCode);
      mockSecurityDoc.data.mockImplementation(() => ({
        mfa_backup_code_hashes: [backupHash],
      }));

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-backup-code', {
        method: 'POST',
        body: JSON.stringify({ code: backupCode }),
      });

      const res = await verifyBackupCodePost(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.verified).toBe(true);
      expect(data.refreshToken).toBe(true);
      expect(mockSetCustomUserClaims).toHaveBeenCalledTimes(1);
      expect(mockSetCustomUserClaims).toHaveBeenCalledWith(mockAuthUser.uid, {
        branch: 'BUSAN',
        rankWeight: 60,
        mfa_auth_time: 1711000000,
      });
    });

    it('잘못된 백업코드 입력 시 400 에러와 setCustomUserClaims 0회여야 한다', async () => {
      mockSecurityDoc.data.mockImplementation(() => ({
        mfa_backup_code_hashes: [hashBackupCode('REAL_CODE_123')],
      }));

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-backup-code', {
        method: 'POST',
        body: JSON.stringify({ code: 'WRONG_CODE_999' }),
      });

      const res = await verifyBackupCodePost(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.success).toBe(false);
      expect(mockSetCustomUserClaims).not.toHaveBeenCalled();
    });

    it('백업코드 인증 시 auth_time이 없으면 400 에러와 setCustomUserClaims 0회여야 한다', async () => {
      mockAuthUser.decoded = {};
      const backupCode = 'BC_NO_AUTHTIME';
      mockSecurityDoc.data.mockImplementation(() => ({
        mfa_backup_code_hashes: [hashBackupCode(backupCode)],
      }));

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-backup-code', {
        method: 'POST',
        body: JSON.stringify({ code: backupCode }),
      });

      const res = await verifyBackupCodePost(req);
      const data = await res.json();

      expect(res.status).toBe(400);
      expect(data.success).toBe(false);
      expect(mockSetCustomUserClaims).not.toHaveBeenCalled();
    });
  });
});
