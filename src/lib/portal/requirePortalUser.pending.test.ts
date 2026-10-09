import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { requirePortalUser, requirePortalSession, portalDenyResponse } from './requirePortalUser';

describe('requirePortalUser & requirePortalSession (PENDING_EMAIL & EMAIL_CHANGED)', () => {
  let dbWrites: { op: string; path: string; data?: any }[];
  let docsStore: Map<string, any>;

  function req(url = 'http://localhost/api/portal/summary', headers: Record<string, string> = {}) {
    return new NextRequest(url, { headers });
  }

  function authHeader(token = 'valid-token') {
    return { Authorization: `Bearer ${token}` };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    dbWrites = [];
    docsStore = new Map();

    docsStore.set('PortalUsers/user-1', {
      company_code: 'COMP_A',
      client_id: 'CL_1',
      client_name: 'Client Alpha',
      email: 'user@example.com',
      status: 'ACTIVE',
      session_version: 1,
    });
    docsStore.set('Companies/COMP_A', {
      company_name: 'Seller Corp',
      portal_settings: { show_ledger: true },
    });
    docsStore.set('Companies/COMP_A/Clients/CL_1', {
      client_name: 'Client Alpha',
      status: 'ACTIVE',
      is_deleted: false,
    });
    docsStore.set('system_config/maintenance', { is_active: false });

    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'user-1',
      email: 'user@example.com',
      portal: true,
      sv: 1,
      firebase: { sign_in_provider: 'custom' },
    });

    const getDocMock = (fullPath: string) => ({
      get: vi.fn(async () => {
        const data = docsStore.get(fullPath);
        return { exists: data !== undefined, data: () => data };
      }),
      set: vi.fn(async (d: any) => dbWrites.push({ op: 'set', path: fullPath, data: d })),
      update: vi.fn(async (d: any) => dbWrites.push({ op: 'update', path: fullPath, data: d })),
      collection: (subCol: string) => ({
        doc: (subId: string) => getDocMock(`${fullPath}/${subCol}/${subId}`),
        add: vi.fn(async (d: any) => {
          dbWrites.push({ op: 'add', path: `${fullPath}/${subCol}`, data: d });
          return { id: 'mock-auto-id' };
        }),
      }),
    });

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => ({
        doc: (id: string) => getDocMock(`${col}/${id}`),
      }),
    });
  });

  // §9-A A-4 PENDING_EMAIL 행
  it('requirePortalUser: PENDING_EMAIL 계정 -> 403 EMAIL_UNVERIFIED, 본문 키 error/code/message 외 0', async () => {
    docsStore.get('PortalUsers/user-1').status = 'PENDING_EMAIL';
    const res = await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()));
    expect(res).toEqual({ ok: false, status: 403, code: 'EMAIL_UNVERIFIED' });

    if (!res.ok) {
      const denyResponse = portalDenyResponse(res);
      expect(denyResponse.status).toBe(403);
      expect(denyResponse.headers.get('Cache-Control')).toBe('no-store');

      const json = await denyResponse.json();
      const allowedKeys = new Set(['error', 'code', 'message']);
      const actualKeys = Object.keys(json);
      for (const k of actualKeys) {
        expect(allowedKeys.has(k)).toBe(true);
      }
      expect(json.code).toBe('EMAIL_UNVERIFIED');
      expect(json.error).toBe('EMAIL_UNVERIFIED');
    }
    expect(dbWrites).toHaveLength(0);
  });

  it('requirePortalSession: allowPendingEmail:true 면 PENDING_EMAIL 도 통과', async () => {
    docsStore.get('PortalUsers/user-1').status = 'PENDING_EMAIL';
    const res = await requirePortalSession(req('http://localhost/api/portal/auth/confirm-email', authHeader()), {
      allowPendingEmail: true,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.user).toEqual({
        uid: 'user-1',
        company_code: 'COMP_A',
        client_id: 'CL_1',
        client_name: 'Client Alpha',
        session_version: 1,
      });
    }
    expect(dbWrites).toHaveLength(0);
  });

  it('requirePortalSession: allowPendingEmail:false 또는 생략 시 403 EMAIL_UNVERIFIED', async () => {
    docsStore.get('PortalUsers/user-1').status = 'PENDING_EMAIL';
    const res1 = await requirePortalSession(req('http://localhost/api/portal/auth/confirm-email', authHeader()), {
      allowPendingEmail: false,
    });
    expect(res1).toEqual({ ok: false, status: 403, code: 'EMAIL_UNVERIFIED' });

    const res2 = await requirePortalSession(req('http://localhost/api/portal/auth/confirm-email', authHeader()));
    expect(res2).toEqual({ ok: false, status: 403, code: 'EMAIL_UNVERIFIED' });
    expect(dbWrites).toHaveLength(0);
  });

  // 10a ⓠ 앞부분: 이메일 다름 · email 키 없음 -> 401 EMAIL_CHANGED · 쓰기 0
  it('토큰 이메일 다름 -> requirePortalUser & requirePortalSession 모두 401 EMAIL_CHANGED, 쓰기 0', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'user-1',
      email: 'attacker@evil.com',
      portal: true,
      sv: 1,
      firebase: { sign_in_provider: 'custom' },
    });

    const resUser = await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()));
    expect(resUser).toEqual({ ok: false, status: 401, code: 'EMAIL_CHANGED' });
    expect(dbWrites).toHaveLength(0);

    const resSession = await requirePortalSession(req('http://localhost/api/portal/auth/logout', authHeader()), {
      allowPendingEmail: true,
    });
    expect(resSession).toEqual({ ok: false, status: 401, code: 'EMAIL_CHANGED' });
    expect(dbWrites).toHaveLength(0);
  });

  it('토큰 email 키 없음 -> requirePortalUser & requirePortalSession 모두 401 EMAIL_CHANGED, 쓰기 0', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'user-1',
      portal: true,
      sv: 1,
      firebase: { sign_in_provider: 'custom' },
    });

    const resUser = await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()));
    expect(resUser).toEqual({ ok: false, status: 401, code: 'EMAIL_CHANGED' });
    expect(dbWrites).toHaveLength(0);

    const resSession = await requirePortalSession(req('http://localhost/api/portal/auth/logout', authHeader()), {
      allowPendingEmail: true,
    });
    expect(resSession).toEqual({ ok: false, status: 401, code: 'EMAIL_CHANGED' });
    expect(dbWrites).toHaveLength(0);
  });

  it('토큰 email 비정상 형식(정규화 예외) -> 401 EMAIL_CHANGED, 쓰기 0', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'user-1',
      email: 'invalid-email-no-at',
      portal: true,
      sv: 1,
      firebase: { sign_in_provider: 'custom' },
    });

    const resUser = await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()));
    expect(resUser).toEqual({ ok: false, status: 401, code: 'EMAIL_CHANGED' });
    expect(dbWrites).toHaveLength(0);
  });
});
