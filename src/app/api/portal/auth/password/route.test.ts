import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
  getAdminApp: vi.fn(() => ({})),
  changePortalPassword: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb, getAdminApp: mocks.getAdminApp }));
vi.mock('firebase-admin/auth', () => ({ getAuth: vi.fn(() => ({})) }));
vi.mock('@/services/portal/portalPasswordChange', () => ({ changePortalPassword: mocks.changePortalPassword }));

import { POST as passwordPost } from './route';

describe('portal password change route (P-4b2)', () => {
  let store: Map<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    store = new Map();

    store.set('PortalUsers/u-active', {
      company_code: 'C1',
      client_id: 'CL1',
      client_name: 'Client 1',
      email: 'active@example.com',
      status: 'ACTIVE',
      session_version: 1,
    });

    store.set('Companies/C1', { status: 'ACTIVE' });
    store.set('Companies/C1/Clients/CL1', { status: 'ACTIVE', is_deleted: false });
    store.set('system_config/maintenance', { is_active: false });

    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'u-active',
      email: 'active@example.com',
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
    });

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => createColMock(col),
    });
  });

  const buildReq = (bodyObj?: any, rawStr?: string, cookie?: string) => {
    const headers: Record<string, string> = {
      authorization: 'Bearer valid-token',
      'content-type': 'application/json',
    };
    if (cookie) headers.cookie = `portal_dc=${cookie}`;
    const body = rawStr !== undefined ? rawStr : JSON.stringify(bodyObj);
    return new NextRequest('http://localhost/api/portal/auth/password', {
      method: 'POST',
      headers,
      body,
    });
  };

  it('ACTIVE 사용자 성공: custom_token 및 Set-Cookie 반환', async () => {
    mocks.changePortalPassword.mockResolvedValue({
      ok: true,
      status: 200,
      custom_token: 'new-custom-token-xyz',
      new_device_cookie: 'new-device-cookie-abc',
      device_expires_at: Date.now() + 100_000_000,
    });

    const req = buildReq(
      { current_password: 'OldPassword123!', new_password: 'NewPassword456!' },
      undefined,
      'old-cookie'
    );
    const res = await passwordPost(req);

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.custom_token).toBe('new-custom-token-xyz');

    const cookieHeader = res.headers.get('Set-Cookie');
    expect(cookieHeader).toContain('portal_dc=new-device-cookie-abc');
    expect(cookieHeader).toContain('Path=/api/portal/auth');
    expect(cookieHeader).toContain('HttpOnly');
    expect(cookieHeader).toContain('Secure');
  });

  it('PENDING_EMAIL 사용자: requirePortalUser 에 의해 403 거부', async () => {
    store.set('PortalUsers/u-pending', {
      company_code: 'C1',
      client_id: 'CL1',
      client_name: 'Client 1',
      email: 'pending@example.com',
      status: 'PENDING_EMAIL',
      session_version: 1,
    });
    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'u-pending',
      email: 'pending@example.com',
      portal: true,
      sv: 1,
      firebase: { sign_in_provider: 'custom' },
    });

    const req = buildReq({ current_password: 'OldPassword123!', new_password: 'NewPassword456!' });
    const res = await passwordPost(req);

    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.code).toBe('EMAIL_UNVERIFIED');
    expect(mocks.changePortalPassword).not.toHaveBeenCalled();
  });

  it('16KB 초과 요청: 413 PAYLOAD_TOO_LARGE', async () => {
    const largeBody = 'a'.repeat(17 * 1024);
    const req = buildReq(undefined, largeBody);
    const res = await passwordPost(req);

    expect(res.status).toBe(413);
    const data = await res.json();
    expect(data.code).toBe('PAYLOAD_TOO_LARGE');
    expect(mocks.changePortalPassword).not.toHaveBeenCalled();
  });

  it('zod strict 위반 (추가 필드 또는 빈 문자열): 400', async () => {
    const reqExtra = buildReq({
      current_password: 'OldPassword123!',
      new_password: 'NewPassword456!',
      extra_field: 'hacked',
    });
    const resExtra = await passwordPost(reqExtra);
    expect(resExtra.status).toBe(400);

    const reqEmpty = buildReq({ current_password: '', new_password: 'NewPassword456!' });
    const resEmpty = await passwordPost(reqEmpty);
    expect(resEmpty.status).toBe(400);
  });
});
