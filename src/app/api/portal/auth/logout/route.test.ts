import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { createStrictTx } from '@/lib/billing/testing/strictTx';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST as logoutPost } from './route';

describe('portal logout API (P-4b2)', () => {
  let store: Map<string, any>;
  let writes: Array<{ type: string; path: string; data?: any }>;
  let accessLogs: any[];

  const cookieVal = 'test-device-cookie-value-12345';
  const cookieHash = crypto.createHash('sha256').update(cookieVal).digest('hex');
  const otherHash = 'other-device-hash-99999';

  beforeEach(() => {
    vi.clearAllMocks();
    store = new Map();
    writes = [];
    accessLogs = [];

    store.set('PortalUsers/user-1', {
      company_code: 'C1',
      client_id: 'CL1',
      client_name: 'Client 1',
      email: 'user1@example.com',
      status: 'ACTIVE',
      session_version: 1,
    });

    store.set('PortalUsers/user-1/Private/devices', {
      devices: [
        { h: cookieHash, created_at: 1000, last_used_at: 1000, expires_at: 99999999 },
        { h: otherHash, created_at: 1000, last_used_at: 1000, expires_at: 99999999 },
      ],
    });

    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'user-1',
      email: 'user1@example.com',
      portal: true,
      sv: 1,
      firebase: { sign_in_provider: 'custom' },
    });

    const createDocMock = (fullPath: string) => ({
      id: fullPath.split('/').pop() || '',
      get: vi.fn(async () => {
        const data = store.get(fullPath);
        return { exists: data !== undefined, id: fullPath.split('/').pop() || '', data: () => data };
      }),
      collection: (subCol: string) => createColMock(`${fullPath}/${subCol}`),
    });

    const createColMock = (colPath: string): any => ({
      doc: (id: string) => createDocMock(`${colPath}/${id}`),
      add: vi.fn(async (data: any) => {
        accessLogs.push({ colPath, data });
        return { id: 'log-1' };
      }),
    });

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => createColMock(col),
      runTransaction: vi.fn(async (callback: (tx: any) => Promise<any>) => {
        const strictTx = createStrictTx({
          get: async (ref: any) => ref.get(),
          update: (ref: any, data: any) => {
            writes.push({ type: 'update', path: ref.id, data });
            const existing = store.get('PortalUsers/user-1/Private/devices') || {};
            store.set('PortalUsers/user-1/Private/devices', { ...existing, ...data });
          },
          set: (ref: any, data: any, options: any) => {
            writes.push({ type: 'set', path: ref.id, data });
          },
        });
        return callback(strictTx);
      }),
    });
  });

  const buildReq = (token?: string, cookie?: string) => {
    const headers: Record<string, string> = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (cookie) headers.cookie = `portal_dc=${cookie}`;
    return new NextRequest('http://localhost/api/portal/auth/logout', { method: 'POST', headers });
  };

  it('인증 성공: 그 기기 항목만 삭제, 다른 기기 유지, 쿠키 비움, LOGOUT 기록 1회', async () => {
    const req = buildReq('valid-token', cookieVal);
    const res = await logoutPost(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true });

    const cookieHeader = res.headers.get('Set-Cookie');
    expect(cookieHeader).toContain('portal_dc=;');
    expect(cookieHeader).toContain('Max-Age=0');
    expect(cookieHeader).toContain('Path=/api/portal/auth');

    expect(writes.length).toBe(1);
    const updatedDevices = store.get('PortalUsers/user-1/Private/devices')?.devices;
    expect(updatedDevices.length).toBe(1);
    expect(updatedDevices[0].h).toBe(otherHash);

    expect(accessLogs.length).toBe(1);
    expect(accessLogs[0].data.action).toBe('LOGOUT');
    expect(accessLogs[0].data.portal_uid).toBe('user-1');
  });

  it('토큰 만료: 200 반환, 쿠키 비움, DB 쓰기 0회, 기록 0회', async () => {
    mocks.verifyFirebaseIdToken.mockRejectedValue(new Error('token expired'));
    const req = buildReq('expired-token', cookieVal);
    const res = await logoutPost(req);

    expect(res.status).toBe(200);
    const cookieHeader = res.headers.get('Set-Cookie');
    expect(cookieHeader).toContain('portal_dc=;');
    expect(cookieHeader).toContain('Max-Age=0');

    expect(writes.length).toBe(0);
    expect(accessLogs.length).toBe(0);
  });

  it('쿠키 없음: 인증 성공이어도 DB 쓰기 0회', async () => {
    const req = buildReq('valid-token');
    const res = await logoutPost(req);

    expect(res.status).toBe(200);
    expect(writes.length).toBe(0);
    expect(accessLogs.length).toBe(0);
  });

  it('PENDING_EMAIL 계정도 로그아웃 허용 (allowPendingEmail)', async () => {
    store.set('PortalUsers/user-pending', {
      company_code: 'C1',
      client_id: 'CL1',
      client_name: 'Client 1',
      email: 'pending@example.com',
      status: 'PENDING_EMAIL',
      session_version: 1,
    });
    store.set('PortalUsers/user-pending/Private/devices', {
      devices: [{ h: cookieHash, created_at: 1000, last_used_at: 1000, expires_at: 99999999 }],
    });
    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'user-pending',
      email: 'pending@example.com',
      portal: true,
      sv: 1,
      firebase: { sign_in_provider: 'custom' },
    });

    const headers = { authorization: 'Bearer valid-token', cookie: `portal_dc=${cookieVal}` };
    const req = new NextRequest('http://localhost/api/portal/auth/logout', { method: 'POST', headers });
    const res = await logoutPost(req);

    expect(res.status).toBe(200);
    expect(writes.length).toBe(1);
    expect(accessLogs.length).toBe(1);
    expect(accessLogs[0].data.portal_uid).toBe('user-pending');
  });
});
