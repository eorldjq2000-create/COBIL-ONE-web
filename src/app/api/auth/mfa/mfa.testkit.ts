// MFA 라우트 시험 공용 목·초기화 (mfa*.test.ts 전용 — 시험 파일이 아니다)
// vi.mock 은 파일마다 끌어올려지므로 각 시험 파일에 그대로 두고, 팩토리만 여기서 가져다 쓴다.
import { vi } from 'vitest';
import type { generateTotpToken as GenerateTotpToken } from '@/lib/totp';

export const mockUserDoc = {
  data: vi.fn(),
  exists: true,
};

export const mockSecurityDoc = {
  data: vi.fn().mockReturnValue({ mfa_backup_code_hashes: [] }),
  exists: true,
};

export const mockSecurityDocRef = {
  get: vi.fn().mockImplementation(async () => mockSecurityDoc),
  set: vi.fn().mockResolvedValue(true),
  update: vi.fn().mockResolvedValue(true),
};

export const mockDocRef = {
  get: vi.fn().mockResolvedValue(mockUserDoc),
  set: vi.fn().mockResolvedValue(true),
  update: vi.fn().mockResolvedValue(true),
  collection: vi.fn().mockReturnValue({
    doc: vi.fn().mockReturnValue(mockSecurityDocRef),
  }),
};

export const mockCollection = {
  doc: vi.fn().mockReturnValue(mockDocRef),
};

export const mockAdminDb = {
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

export const mockGetUser = vi.fn().mockResolvedValue({
  customClaims: { branch: 'HQ', rankWeight: 70 },
});
export const mockSetCustomUserClaims = vi.fn().mockResolvedValue(true);

export const mockVerifyTotpToken = vi.fn();

export let mockAuthUser: any = {
  uid: 'test-user-uid',
  email: 'test@cobil.com',
  decoded: { auth_time: 1711000000 },
  userData: { email: 'test@cobil.com', rank: '사원', role: 'staff' },
};

// vi.mock 팩토리 본문 (각 시험 파일에서 `await import('./mfa.testkit')` 로 불러 쓴다)
export const firebaseAdminModule = () => ({
  getAdminDb: () => mockAdminDb,
  getAdminApp: () => ({}),
  adminApp: {},
});

export const firebaseAuthModule = () => ({
  getAuth: () => ({
    getUser: mockGetUser,
    setCustomUserClaims: mockSetCustomUserClaims,
  }),
});

export const totpModule = <T extends object>(actual: T) => ({
  ...actual,
  verifyTotpToken: (secret: string, token: string) => mockVerifyTotpToken(secret, token),
});

export const apiAuthModule = <T extends object>(actual: T) => ({
  ...actual,
  verifyUser: vi.fn(async () => mockAuthUser),
  resolveUidFromRequest: vi.fn(async () => ({
    uid: mockAuthUser?.uid,
    decoded: mockAuthUser?.decoded,
    status: mockAuthUser?.uid ? 200 : 401,
  })),
});

// 원래 mfa.test.ts 의 beforeEach 본문 그대로 (순서 포함)
export function resetMfaMocks(generateTotpToken: typeof GenerateTotpToken) {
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
}
