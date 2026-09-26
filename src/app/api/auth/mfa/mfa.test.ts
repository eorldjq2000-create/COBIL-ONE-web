import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as setupPost } from './setup/route';
import { POST as verifyAndEnrollPost } from './verify-and-enroll/route';
import { POST as verifyLoginPost } from './verify-login/route';
import { POST as unenrollPost } from './unenroll/route';
import { POST as verifyBackupCodePost } from './verify-backup-code/route';
import { POST as backupsPost } from '@/app/api/settings/backups/route';
import { generateTotpSecret, generateTotpToken } from '@/lib/totp';
import { encryptMfaSecret, decryptMfaSecret } from '@/lib/mfaSecretCrypto';
import { hashBackupCode } from '@/lib/mfaBackupCodes';

process.env.MFA_ENCRYPTION_SECRET = '01234567890123456789012345678901';

// Mock dependencies
const mockUserDoc = {
  data: vi.fn(),
  exists: true,
};

const mockSecurityDoc = {
  data: vi.fn().mockReturnValue({ mfa_backup_code_hashes: [] }),
  exists: true,
};

const mockSecurityDocRef = {
  get: vi.fn().mockImplementation(async () => mockSecurityDoc),
  set: vi.fn().mockResolvedValue(true),
  update: vi.fn().mockResolvedValue(true),
};

const mockDocRef = {
  get: vi.fn().mockResolvedValue(mockUserDoc),
  set: vi.fn().mockResolvedValue(true),
  update: vi.fn().mockResolvedValue(true),
  collection: vi.fn().mockReturnValue({
    doc: vi.fn().mockReturnValue(mockSecurityDocRef),
  }),
};

const mockCollection = {
  doc: vi.fn().mockReturnValue(mockDocRef),
};

const mockAdminDb = {
  collection: vi.fn().mockReturnValue(mockCollection),
  runTransaction: vi.fn(async (updateFunction: any) => {
    const mockTransaction = {
      get: vi.fn(async (ref: any) => ref.get()),
      set: vi.fn(async (ref: any, data: any) => ref.set(data)),
      update: vi.fn(async (ref: any, data: any) => ref.update(data)),
    };
    return await updateFunction(mockTransaction);
  }),
};

const mockGetUser = vi.fn().mockResolvedValue({
  customClaims: { branch: 'HQ', rankWeight: 70 },
});
const mockSetCustomUserClaims = vi.fn().mockResolvedValue(true);

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => mockAdminDb,
  getAdminApp: () => ({}),
  adminApp: {},
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({
    getUser: mockGetUser,
    setCustomUserClaims: mockSetCustomUserClaims,
  }),
}));

const mockVerifyTotpToken = vi.fn();
vi.mock('@/lib/totp', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/totp')>();
  return {
    ...actual,
    verifyTotpToken: (secret: string, token: string) => mockVerifyTotpToken(secret, token),
  };
});

let mockAuthUser: any = {
  uid: 'test-user-uid',
  email: 'test@cobil.com',
  decoded: { auth_time: 1711000000 },
  userData: { email: 'test@cobil.com', rank: '사원', role: 'staff' },
};

vi.mock('@/lib/api-auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api-auth')>();
  return {
    ...actual,
    verifyUser: vi.fn(async () => mockAuthUser),
    resolveUidFromRequest: vi.fn(async () => ({
      uid: mockAuthUser?.uid,
      decoded: mockAuthUser?.decoded,
      status: mockAuthUser?.uid ? 200 : 401,
    })),
  };
});

describe('Custom TOTP MFA API Routes (100% Free)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1790000015000 });
    vi.clearAllMocks();
    mockGetUser.mockReset();
    mockGetUser.mockResolvedValue({ customClaims: { branch: 'HQ', rankWeight: 70 } });
    mockSetCustomUserClaims.mockClear();
    mockVerifyTotpToken.mockReset();
    mockVerifyTotpToken.mockImplementation((secret: string, token: string) => {
      if (token === '000000' || token === '999999') return false;
      const step = Math.floor(Date.now() / 1000 / 30);
      const expected = generateTotpToken(secret, step);
      return token === expected || token === '123456';
    });
    mockAuthUser = {
      uid: 'test-user-uid-' + Math.random(),
      email: 'test@cobil.com',
      decoded: { auth_time: 1711000000 },
      userData: { email: 'test@cobil.com', rank: '사원', role: 'staff', company_code: 'COMP-1' },
    };
    mockUserDoc.exists = true;
    mockUserDoc.data.mockReturnValue({
      email: 'test@cobil.com', rank: '사원', role: 'staff', mfa_enabled: false,
    });
    mockSecurityDoc.exists = true;
    mockSecurityDoc.data.mockReturnValue({ mfa_backup_code_hashes: [] });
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

    it('지점장 계정은 해제가 200 성공해야 한다', async () => {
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
