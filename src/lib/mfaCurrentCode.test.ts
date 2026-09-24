import { describe, it, expect, vi, beforeEach } from 'vitest';
import { verifyCurrentMfaCode } from './mfaCurrentCode';
import { generateTotpSecret, generateTotpToken } from './totp';
import { encryptMfaSecret } from './mfaSecretCrypto';
import { hashBackupCode } from './mfaBackupCodes';

process.env.MFA_ENCRYPTION_SECRET = '01234567890123456789012345678901';

describe('mfaCurrentCode unit tests', () => {
  let mockUser: any;
  let mockSecurity: any;
  let mockAdminDb: any;

  beforeEach(() => {
    mockUser = {
      exists: true,
      data: () => ({
        mfa_enabled: true,
        mfa_secret: null,
      }),
    };

    mockSecurity = {
      exists: true,
      data: () => ({
        mfa_backup_code_hashes: [],
      }),
    };

    const mockSecurityRef = {
      get: vi.fn(async () => mockSecurity),
    };

    const mockUserRef = {
      get: vi.fn(async () => mockUser),
      collection: vi.fn((colName: string) => {
        if (colName === 'Private') {
          return {
            doc: vi.fn((docName: string) => {
              if (docName === 'security') {
                return mockSecurityRef;
              }
              return { get: vi.fn(async () => ({ exists: false, data: () => undefined })) };
            }),
          };
        }
        return { doc: vi.fn(() => ({ get: vi.fn(async () => ({ exists: false })) })) };
      }),
    };

    mockAdminDb = {
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') {
          return {
            doc: vi.fn(() => mockUserRef),
          };
        }
        return { doc: vi.fn() };
      }),
      runTransaction: vi.fn(async (updateFunction: any) => {
        const mockTransaction = {
          get: vi.fn(async (ref: any) => ref.get()),
          set: vi.fn(async (ref: any, data: any) => {
            if (data.mfa_backup_code_hashes) {
              mockSecurity.data = () => ({
                mfa_backup_code_hashes: data.mfa_backup_code_hashes,
              });
            }
          }),
          update: vi.fn(async (ref: any, data: any) => {
            if (data.mfa_backup_code_hashes) {
              mockSecurity.data = () => ({
                mfa_backup_code_hashes: data.mfa_backup_code_hashes,
              });
            }
          }),
        };
        return await updateFunction(mockTransaction);
      }),
    };
  });

  it('미등록 사용자이거나 mfa_enabled가 false이면 false를 반환해야 한다', async () => {
    // 1. 유저 문서 미존재
    mockUser.exists = false;
    let res = await verifyCurrentMfaCode(mockAdminDb as any, 'uid-1', '123456');
    expect(res).toBe(false);

    // 2. mfa_enabled = false
    mockUser.exists = true;
    mockUser.data = () => ({ mfa_enabled: false });
    res = await verifyCurrentMfaCode(mockAdminDb as any, 'uid-1', '123456');
    expect(res).toBe(false);
  });

  it('올바른 TOTP 6자리 코드면 true, 틀리면 false를 반환해야 한다', async () => {
    const plainSecret = generateTotpSecret();
    const encryptedSecret = encryptMfaSecret(plainSecret);
    const validToken = generateTotpToken(plainSecret, Math.floor(Date.now() / 1000 / 30));

    mockUser.data = () => ({
      mfa_enabled: true,
      mfa_secret: encryptedSecret,
    });

    const success = await verifyCurrentMfaCode(mockAdminDb as any, 'uid-1', validToken);
    expect(success).toBe(true);

    const fail = await verifyCurrentMfaCode(mockAdminDb as any, 'uid-1', '000000');
    expect(fail).toBe(false);
  });

  it('백업코드는 1회용으로 트랜잭션 내에서 소비되어야 한다', async () => {
    const backupCode = 'ABCDE12345';
    const hashed = hashBackupCode(backupCode);

    mockUser.data = () => ({
      mfa_enabled: true,
      mfa_secret: encryptMfaSecret(generateTotpSecret()),
    });

    mockSecurity.data = () => ({
      mfa_backup_code_hashes: [hashed],
    });

    // 1회차 사용: 성공
    const firstTry = await verifyCurrentMfaCode(mockAdminDb as any, 'uid-1', backupCode);
    expect(firstTry).toBe(true);
    expect(mockAdminDb.runTransaction).toHaveBeenCalledTimes(1);

    // 2회차 사용 (동일 코드): 이미 사용되었으므로 실패
    const secondTry = await verifyCurrentMfaCode(mockAdminDb as any, 'uid-1', backupCode);
    expect(secondTry).toBe(false);
  });
});
