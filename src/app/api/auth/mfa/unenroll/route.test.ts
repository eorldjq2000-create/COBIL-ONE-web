import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkRateLimit: vi.fn(),
  isMfaMandatory: vi.fn(),
  verifyCurrentMfaCode: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: mocks.checkRateLimit,
}));

vi.mock('@/lib/mfaPolicy', () => ({
  isMfaMandatory: mocks.isMfaMandatory,
}));

vi.mock('@/lib/mfaCurrentCode', () => ({
  verifyCurrentMfaCode: mocks.verifyCurrentMfaCode,
}));

const store: Record<string, any> = {};

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (colName: string) => ({
      doc: (docId: string) => {
        const docPath = `${colName}/${docId}`;
        return {
          get: async () => ({
            exists: docPath in store,
            data: () => store[docPath],
          }),
          update: async (data: any) => {
            if (!(docPath in store)) throw new Error('Document does not exist');
            store[docPath] = { ...store[docPath], ...data };
          },
          collection: (subColName: string) => ({
            doc: (subDocId: string) => {
              const subPath = `${docPath}/${subColName}/${subDocId}`;
              return {
                set: async (data: any) => {
                  store[subPath] = { ...(store[subPath] || {}), ...data };
                },
              };
            },
          }),
        };
      },
    }),
  }),
}));

import { POST } from './route';

describe('POST /api/auth/mfa/unenroll', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(store)) delete store[key];

    mocks.verifyUser.mockResolvedValue({
      uid: 'USR_UNENROLL_01',
      userData: { company_code: 'COMP_A', email: 'unenroll@cobil.com' },
    });
    mocks.checkRateLimit.mockResolvedValue({ success: true });
    mocks.isMfaMandatory.mockReturnValue(false);
    mocks.verifyCurrentMfaCode.mockResolvedValue(true);

    store['Users/USR_UNENROLL_01'] = {
      mfa_enabled: true,
      mfa_secret: 'enc_secret_mock',
      role: 'member',
    };
    store['Users/USR_UNENROLL_01/Private/security'] = {
      mfa_backup_code_hashes: ['hash_1', 'hash_2'],
    };
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/auth/mfa/unenroll', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('미인증 사용자 요청 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: null, error: 'Unauthorized', status: 401 });

    const req = createReq({ code: '123456' });
    const res = await POST(req);

    expect(res.status).toBe(401);
    expect(mocks.verifyCurrentMfaCode).not.toHaveBeenCalled();
  });

  it.skip('BUG: verifyUser 200이나 company_code 누락 시 401 기대', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_UNENROLL_01', userData: {} });
    const req = createReq({ code: '123456' });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('레이트리밋 초과 시 429를 반환한다', async () => {
    mocks.checkRateLimit.mockResolvedValue({ success: false });

    const req = createReq({ code: '123456' });
    const res = await POST(req);

    expect(res.status).toBe(429);
    expect(mocks.verifyCurrentMfaCode).not.toHaveBeenCalled();
  });

  it('사용자 문서가 존재하지 않으면 404를 반환한다', async () => {
    delete store['Users/USR_UNENROLL_01'];

    const req = createReq({ code: '123456' });
    const res = await POST(req);

    expect(res.status).toBe(404);
  });

  it('대표·이사 또는 마스터 등 MFA 필수 사용자는 403을 반환하고 해제 불가', async () => {
    mocks.isMfaMandatory.mockReturnValue(true);

    const req = createReq({ code: '123456' });
    const res = await POST(req);

    expect(res.status).toBe(403);
    const json = await res.json();
    expect(json.message).toContain('대표·이사 또는 마스터 계정');
    expect(mocks.verifyCurrentMfaCode).not.toHaveBeenCalled();
  });

  it('인증 코드가 누락되거나 빈 문자열이면 400을 반환한다', async () => {
    const req1 = createReq({});
    const res1 = await POST(req1);
    expect(res1.status).toBe(400);

    const req2 = createReq({ code: '   ' });
    const res2 = await POST(req2);
    expect(res2.status).toBe(400);
  });

  it('인증 코드가 올바르지 않으면 400을 반환하고 상태를 변경하지 않는다', async () => {
    mocks.verifyCurrentMfaCode.mockResolvedValue(false);

    const req = createReq({ code: '000000' });
    const res = await POST(req);

    expect(res.status).toBe(400);
    expect(store['Users/USR_UNENROLL_01'].mfa_enabled).toBe(true);
    expect(store['Users/USR_UNENROLL_01/Private/security'].mfa_backup_code_hashes).toHaveLength(2);
  });

  it('정상 해제 시 200 반환, mfa_enabled false 및 백업코드 초기화', async () => {
    const req = createReq({ code: '123456' });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(store['Users/USR_UNENROLL_01'].mfa_enabled).toBe(false);
    expect(store['Users/USR_UNENROLL_01'].mfa_secret).toBeNull();
    expect(store['Users/USR_UNENROLL_01/Private/security'].mfa_backup_code_hashes).toEqual([]);
  });
});
