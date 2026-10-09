import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { requirePortalUser, PortalUserContext } from './requirePortalUser';

describe('requirePortalUser (F12 steps 1-9)', () => {
  let dbReads: string[];
  let dbWrites: { op: string; path: string; data?: any }[];
  let docsStore: Map<string, any>;

  const req = (url = 'http://localhost/api/portal/summary', headers: Record<string, string> = {}) =>
    new NextRequest(url, { headers });
  const authHeader = (token = 'valid-token') => ({ Authorization: `Bearer ${token}` });

  beforeEach(() => {
    vi.clearAllMocks();
    dbReads = [];
    dbWrites = [];
    docsStore = new Map();

    docsStore.set('PortalUsers/user-1', {
      company_code: 'COMP_A', client_id: 'CL_1', client_name: 'Client Alpha',
      email: 'user@example.com', status: 'ACTIVE', session_version: 1,
    });
    docsStore.set('Companies/COMP_A', {
      company_name: 'Seller Corp',
      document_profile: { company_name: 'Seller Corp', logo_data_url: 'https://img.com/logo.png' },
      portal_settings: { show_ledger: true },
    });
    docsStore.set('Companies/COMP_A/Clients/CL_1', {
      client_name: 'Client Alpha', status: 'ACTIVE', is_deleted: false,
    });
    docsStore.set('system_config/maintenance', { is_active: false });

    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'user-1', email: 'user@example.com', portal: true, sv: 1,
      firebase: { sign_in_provider: 'custom' },
    });

    const getDocMock = (fullPath: string) => ({
      get: vi.fn(async () => {
        dbReads.push(fullPath);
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
      collection: (col: string) => ({ doc: (id: string) => getDocMock(`${col}/${id}`) }),
    });
  });

  // Step 1: Bearer
  it('1. Authorization 헤더 없음/소문자/공백 2개 -> 401 UNAUTHORIZED, 쓰기 0', async () => {
    expect(await requirePortalUser(req())).toEqual({ ok: false, status: 401, code: 'UNAUTHORIZED' });
    expect(await requirePortalUser(req('http://localhost/api/portal/summary', { Authorization: 'bearer token' }))).toEqual({ ok: false, status: 401, code: 'UNAUTHORIZED' });
    expect(await requirePortalUser(req('http://localhost/api/portal/summary', { Authorization: 'Bearer  token' }))).toEqual({ ok: false, status: 401, code: 'UNAUTHORIZED' });
    expect(dbWrites).toHaveLength(0);
  });

  // Step 2: verify token
  it('2. 토큰 검증 실패 -> 401 UNAUTHORIZED, 쓰기 0', async () => {
    mocks.verifyFirebaseIdToken.mockRejectedValue(new Error('Invalid token'));
    expect(await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()))).toEqual({ ok: false, status: 401, code: 'UNAUTHORIZED' });
    expect(dbWrites).toHaveLength(0);
  });

  // Step 3: claims
  it('3. portal 키 없음 (내부 직원 토큰) -> 403 NOT_PORTAL_ACCOUNT, 쓰기 0', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-1', email: 'user@example.com', sv: 1, firebase: { sign_in_provider: 'custom' } });
    expect(await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()))).toEqual({ ok: false, status: 403, code: 'NOT_PORTAL_ACCOUNT' });
    expect(dbWrites).toHaveLength(0);
  });
  it('3-변형. portal:false (키 존재) -> 포털로 취급되어 통과', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-1', email: 'user@example.com', portal: false, sv: 1, firebase: { sign_in_provider: 'custom' } });
    expect((await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()))).ok).toBe(true);
  });
  it('3-변형. sign_in_provider password -> 401 SESSION_EXPIRED, 쓰기 0', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-1', email: 'user@example.com', portal: true, sv: 1, firebase: { sign_in_provider: 'password' } });
    expect(await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()))).toEqual({ ok: false, status: 401, code: 'SESSION_EXPIRED' });
    expect(dbWrites).toHaveLength(0);
  });
  it('3-변형. sv 문자열 "1" / 1.5 / 누락 -> 401 SESSION_EXPIRED', async () => {
    for (const sv of ['1', 1.5, undefined]) {
      mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'user-1', email: 'user@example.com', portal: true, sv, firebase: { sign_in_provider: 'custom' } });
      expect(await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()))).toEqual({ ok: false, status: 401, code: 'SESSION_EXPIRED' });
    }
  });

  // Step 4: PortalUsers/{uid}
  it('4. PortalUsers 없음 -> 403 PORTAL_FORBIDDEN, Companies 읽기 0', async () => {
    docsStore.delete('PortalUsers/user-1');
    expect(await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()))).toEqual({ ok: false, status: 403, code: 'PORTAL_FORBIDDEN' });
    expect(dbReads.filter(p => p.startsWith('Companies'))).toHaveLength(0);
    expect(dbWrites).toHaveLength(0);
  });
  it('4. status DISABLED -> 403 ACCOUNT_DISABLED, Companies 읽기 0', async () => {
    docsStore.get('PortalUsers/user-1').status = 'DISABLED';
    expect(await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()))).toEqual({ ok: false, status: 403, code: 'ACCOUNT_DISABLED' });
    expect(dbReads.filter(p => p.startsWith('Companies'))).toHaveLength(0);
  });
  it('4. decoded.sv !== session_version -> 401 SESSION_EXPIRED', async () => {
    docsStore.get('PortalUsers/user-1').session_version = 2;
    expect(await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()))).toEqual({ ok: false, status: 401, code: 'SESSION_EXPIRED' });
  });

  // Step 5: Companies
  it('5. Companies 없음 또는 DELETED -> 403 COMPANY_INACTIVE', async () => {
    docsStore.get('Companies/COMP_A').status = 'DELETED';
    expect(await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()))).toEqual({ ok: false, status: 403, code: 'COMPANY_INACTIVE' });
  });
  it('5. subscriptionStatus EXPIRED -> 403 COMPANY_SUSPENDED', async () => {
    docsStore.get('Companies/COMP_A').subscriptionStatus = 'EXPIRED';
    expect(await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()))).toEqual({ ok: false, status: 403, code: 'COMPANY_SUSPENDED' });
  });

  // Step 6: Clients
  it('6. Clients 없음 또는 INACTIVE 또는 is_deleted -> 403 CLIENT_INACTIVE', async () => {
    docsStore.get('Companies/COMP_A/Clients/CL_1').status = 'INACTIVE';
    expect(await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()))).toEqual({ ok: false, status: 403, code: 'CLIENT_INACTIVE' });
  });

  // Step 7: maintenance
  it('7. system_config/maintenance is_active -> 503 MAINTENANCE', async () => {
    docsStore.set('system_config/maintenance', { is_active: true, message: '서버 정기 점검' });
    expect(await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()))).toEqual({ ok: false, status: 503, code: 'MAINTENANCE', message: '서버 정기 점검' });
  });

  // Step 8: query
  it('8. 쿼리 Client_ID=남의값 -> 403 SCOPE_MISMATCH 및 PortalAccessLogs add 1회', async () => {
    const res = await requirePortalUser(req('http://localhost/api/portal/orders?Client_ID=OTHER_CL', authHeader()));
    expect(res).toEqual({ ok: false, status: 403, code: 'SCOPE_MISMATCH', message: expect.any(String) });
    expect(dbWrites).toHaveLength(1);
    expect(dbWrites[0].op).toBe('add');
    expect(dbWrites[0].path).toBe('Companies/COMP_A/PortalAccessLogs');
    expect(dbWrites[0].data.flags).toEqual(['SCOPE_MISMATCH']);
  });
  it('8. 쿼리 client%5Fid=자기값 -> 정상 통과', async () => {
    const res = await requirePortalUser(req('http://localhost/api/portal/orders?client%5Fid=CL_1', authHeader()));
    expect(res.ok).toBe(true);
    expect(dbWrites).toHaveLength(0);
  });
  it('8. 쿼리 cursor 두 번 -> 400 DUPLICATE_PARAM', async () => {
    const res = await requirePortalUser(req('http://localhost/api/portal/orders?cursor=c1&cursor=c2', authHeader()), {
      allowQuery: ['cursor'],
    });
    expect(res).toEqual({ ok: false, status: 400, code: 'DUPLICATE_PARAM', message: expect.any(String) });
    expect(dbWrites).toHaveLength(0);
  });

  // Step 9: Success & F12-9 toEqual
  it('9. 성공 시 F12-9 모양 toEqual 검증', async () => {
    const res = await requirePortalUser(req('http://localhost/api/portal/summary', authHeader()));
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const expectedUser: PortalUserContext = {
      uid: 'user-1',
      company_code: 'COMP_A',
      client_id: 'CL_1',
      client_name: 'Client Alpha',
      session_version: 1,
      settings: { show_ledger: true },
      seller: { name: 'Seller Corp', logo: 'https://img.com/logo.png' },
    };
    expect(res.user).toEqual(expectedUser);
    expect(dbWrites).toHaveLength(0);
  });
});
