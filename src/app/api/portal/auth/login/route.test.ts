import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import * as portalLoginService from '@/services/portal/portalLogin';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn().mockReturnValue({}),
  getAdminApp: vi.fn().mockReturnValue({}),
}));

vi.mock('firebase-admin/auth', () => ({
  getAuth: vi.fn().mockReturnValue({}),
}));

describe('POST /api/portal/auth/login route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('성공 시 Set-Cookie 속성 정확히 (Path=/api/portal/auth, HttpOnly, Secure, SameSite=Strict, Max-Age)', async () => {
    vi.spyOn(portalLoginService, 'portalLogin').mockResolvedValue({
      custom_token: 'tok-abc',
      status: 'ACTIVE',
      deviceCookie: { value: 'cookie-xyz', maxAgeSec: 15552000 },
    });

    const req = new NextRequest('http://localhost/api/portal/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.com', password: 'Password123!' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ custom_token: 'tok-abc', status: 'ACTIVE' });

    const setCookie = res.headers.get('set-cookie');
    expect(setCookie).toBeTruthy();
    expect(setCookie).toContain('portal_dc=cookie-xyz');
    expect(setCookie).toContain('Path=/api/portal/auth');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie?.toLowerCase()).toContain('samesite=strict');
    expect(setCookie).toContain('Max-Age=15552000');
  });

  it('PENDING_EMAIL 은 쿠키 없음', async () => {
    vi.spyOn(portalLoginService, 'portalLogin').mockResolvedValue({
      custom_token: 'tok-pending',
      status: 'PENDING_EMAIL',
    });

    const req = new NextRequest('http://localhost/api/portal/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.com', password: 'Password123!' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ custom_token: 'tok-pending', status: 'PENDING_EMAIL' });

    const setCookie = res.headers.get('set-cookie');
    expect(setCookie).toBeNull();
  });

  it('모르는 키 400', async () => {
    const req = new NextRequest('http://localhost/api/portal/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'user@example.com', password: 'Password123!', unknown_key: true }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('INVALID_INPUT');
  });

  it('16KB 초과 413 (content-length 및 body byte length)', async () => {
    const largeBody = JSON.stringify({ email: 'a@b.com', password: 'x'.repeat(16385) });
    const req = new NextRequest('http://localhost/api/portal/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(largeBody)) },
      body: largeBody,
    });

    const res = await POST(req);
    expect(res.status).toBe(413);
    const body = await res.json();
    expect(body.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
