import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as setupPost } from './setup/route';
import { POST as verifyAndEnrollPost } from './verify-and-enroll/route';
import { POST as verifyLoginPost } from './verify-login/route';
import { POST as unenrollPost } from './unenroll/route';
import { generateTotpSecret, generateTotpToken } from '@/lib/totp';
import { encryptMfaSecret, decryptMfaSecret } from '@/lib/mfaSecretCrypto';

process.env.MFA_ENCRYPTION_SECRET = '01234567890123456789012345678901';

// Mock dependencies
const mockUserDoc = {
  data: vi.fn(),
  exists: true,
};

const mockSecurityDocRef = {
  get: vi.fn().mockResolvedValue({ exists: false, data: () => undefined }),
  set: vi.fn().mockResolvedValue(true),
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
};

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => mockAdminDb,
}));

let mockAuthUser: any = {
  uid: 'test-user-uid',
  email: 'test@cobil.com',
  userData: { email: 'test@cobil.com', rank: '사원', role: 'staff' },
};

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn(async () => mockAuthUser),
}));

describe('Custom TOTP MFA API Routes (100% Free)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthUser = {
      uid: 'test-user-uid-' + Math.random(),
      email: 'test@cobil.com',
      userData: { email: 'test@cobil.com', rank: '사원', role: 'staff' },
    };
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
  });

  describe('POST /api/auth/mfa/verify-login', () => {
    it('로그인 시 올바른 6자리 코드를 입력하면 성공해야 한다 (암호화된 mfa_secret 지원)', async () => {
      const secret = generateTotpSecret();
      const currentToken = generateTotpToken(secret, Math.floor(Date.now() / 1000 / 30));
      const encryptedSecret = encryptMfaSecret(secret);

      mockUserDoc.data.mockReturnValue({
        mfa_enabled: true,
        mfa_secret: encryptedSecret,
      });

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/verify-login', {
        method: 'POST',
        body: JSON.stringify({
          code: currentToken,
        }),
      });

      const res = await verifyLoginPost(req);
      const data = await res.json();

      expect(res.status).toBe(200);
      expect(data.success).toBe(true);
      expect(data.verified).toBe(true);
    });

    it('로그인 시 잘못된 코드를 입력하면 400 에러를 반환해야 한다', async () => {
      const secret = generateTotpSecret();
      const encryptedSecret = encryptMfaSecret(secret);
      mockUserDoc.data.mockReturnValue({
        mfa_enabled: true,
        mfa_secret: encryptedSecret,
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
    });

    it('5회 초과 요청 시 Rate Limit 429 에러가 발동해야 한다', async () => {
      const fixedUid = 'rate-limit-login-uid';
      mockAuthUser.uid = fixedUid;
      mockUserDoc.data.mockReturnValue({
        mfa_enabled: true,
        mfa_secret: encryptMfaSecret(generateTotpSecret()),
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
    });
  });

  describe('POST /api/auth/mfa/unenroll', () => {
    it('지점장 이상 계정은 해제가 403 차단되어야 한다', async () => {
      mockUserDoc.data.mockReturnValue({
        rank: '지점장',
        role: 'staff',
        mfa_enabled: true,
      });

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/unenroll', {
        method: 'POST',
      });

      const res = await unenrollPost(req);
      const data = await res.json();

      expect(res.status).toBe(403);
      expect(data.success).toBe(false);
      expect(mockDocRef.update).not.toHaveBeenCalled();
    });

    it('일반 사원 계정은 해제가 허용되어야 한다', async () => {
      mockUserDoc.data.mockReturnValue({
        rank: '사원',
        role: 'staff',
        mfa_enabled: true,
      });

      const req = new NextRequest('http://localhost:3000/api/auth/mfa/unenroll', {
        method: 'POST',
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
    });
  });
});
