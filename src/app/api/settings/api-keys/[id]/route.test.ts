import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), checkRateLimit: vi.fn(),
  isAllowedOrigin: vi.fn(), logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w1' }),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/security/originGuard', () => ({ isAllowedOrigin: mocks.isAllowedOrigin }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import { DELETE } from './route';

function makeMockDb(opts: { keyDoc?: any }) {
  let writeCount = 0;
  const updated: any[] = [];
  let readAfterWrite = false;
  const tx = {
    get: async () => {
      if (writeCount > 0) readAfterWrite = true;
      return { exists: opts.keyDoc !== undefined, data: () => opts.keyDoc };
    },
    update: (ref: any, d: any) => { writeCount++; updated.push({ ref, d }); },
  };
  return {
    collection: () => ({
      doc: () => ({
        get: async () => ({ exists: opts.keyDoc !== undefined, data: () => opts.keyDoc }),
      }),
    }),
    runTransaction: async (cb: any) => cb(tx),
    get writeCount() { return writeCount; },
    get updated() { return updated; },
    get readAfterWrite() { return readAfterWrite; },
  };
}

function req(id: string, origin = 'http://localhost:3000') {
  return new NextRequest(`http://localhost:3000/api/settings/api-keys/${id}`, {
    method: 'DELETE',
    headers: { origin },
  });
}

describe('/api/settings/api-keys/[id] route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockResolvedValue({ success: true });
    mocks.isAllowedOrigin.mockReturnValue(true);
    mocks.verifyUser.mockResolvedValue({ uid: 'u_master', userData: { company_code: 'CO1', role: 'master' } });
  });

  it('사원·부장 → 403, 쓰기 0', async () => {
    const db = makeMockDb({ keyDoc: { company_code: 'CO1', revoked: false } });
    mocks.getAdminDb.mockReturnValue(db);

    mocks.verifyUser.mockResolvedValueOnce({ uid: 'u_staff', userData: { company_code: 'CO1', role: 'staff', rank: '사원' } });
    const resStaff = await DELETE(req('key123'), { params: Promise.resolve({ id: 'key123' }) });
    expect(resStaff.status).toBe(403);

    mocks.verifyUser.mockResolvedValueOnce({ uid: 'u_mgr', userData: { company_code: 'CO1', role: 'manager', rank: '부장' } });
    const resMgr = await DELETE(req('key123'), { params: Promise.resolve({ id: 'key123' }) });
    expect(resMgr.status).toBe(403);
    expect(db.writeCount).toBe(0);
  });

  it('출처 불일치 → 403, 쓰기 0', async () => {
    const db = makeMockDb({ keyDoc: { company_code: 'CO1', revoked: false } });
    mocks.getAdminDb.mockReturnValue(db);
    mocks.isAllowedOrigin.mockReturnValue(false);

    const res = await DELETE(req('key123', 'https://evil.com'), { params: Promise.resolve({ id: 'key123' }) });
    expect(res.status).toBe(403);
    expect(db.writeCount).toBe(0);
  });

  it('다른 회사 키 DELETE → 404, 쓰기 0', async () => {
    const dbOtherCo = makeMockDb({ keyDoc: { company_code: 'OTHER_CO', revoked: false } });
    mocks.getAdminDb.mockReturnValue(dbOtherCo);

    const resOther = await DELETE(req('keyOther'), { params: Promise.resolve({ id: 'keyOther' }) });
    expect(resOther.status).toBe(404);
    expect(dbOtherCo.writeCount).toBe(0);

    const dbNotFound = makeMockDb({ keyDoc: undefined });
    mocks.getAdminDb.mockReturnValue(dbNotFound);
    const resNotFound = await DELETE(req('nonexistent'), { params: Promise.resolve({ id: 'nonexistent' }) });
    expect(resNotFound.status).toBe(404);
    expect(dbNotFound.writeCount).toBe(0);
  });

  it('이미 폐기됨 → 200 already_revoked, 쓰기 0', async () => {
    const db = makeMockDb({ keyDoc: { company_code: 'CO1', revoked: true } });
    mocks.getAdminDb.mockReturnValue(db);

    const res = await DELETE(req('keyRevoked'), { params: Promise.resolve({ id: 'keyRevoked' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.already_revoked).toBe(true);
    expect(db.writeCount).toBe(0);
  });

  it('성공 → 200 revoked: true, update 1회, WORM DELETE 호출 (토큰/hash 없음)', async () => {
    const db = makeMockDb({
      keyDoc: {
        name: 'KeyToDelete',
        scopes: ['read:items'],
        company_code: 'CO1',
        revoked: false,
        expires_at: new Date('2026-12-31T00:00:00.000Z'),
      },
    });
    mocks.getAdminDb.mockReturnValue(db);

    const res = await DELETE(req('keyToDel'), { params: Promise.resolve({ id: 'keyToDel' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.revoked).toBe(true);
    expect(db.writeCount).toBe(1);
    expect(db.readAfterWrite).toBe(false);

    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
    const wormCall = mocks.logWORMEvent.mock.calls[0][0];
    expect(wormCall.actionType).toBe('DELETE');
    expect(wormCall.targetModule).toBe('PUBLIC_API_KEY');
    expect(wormCall.targetId).toBe('keyToDel');
    expect(wormCall.token).toBeUndefined();
    expect(wormCall.hash).toBeUndefined();
    expect(wormCall.after_state).toEqual({
      name: 'KeyToDelete',
      scopes: ['read:items'],
      expires_at: expect.any(String),
    });
  });
});
