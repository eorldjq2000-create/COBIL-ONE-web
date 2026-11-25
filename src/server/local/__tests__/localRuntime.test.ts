import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as jose from 'jose';
import { NextRequest } from 'next/server';
import { isPrivateLanIp, evaluateLocalRouteGuard } from '../lanGuard';
import {
  computeAlertStage,
  getLicenseStatus,
  verifyOfflineTicketToken,
  LicenseClientError,
} from '../licenseClient';
import { verifyAccessToken } from '../../auth/verifyAccessToken';
import { proxy } from '../../../proxy';

const DAY_MS = 86_400_000;

describe('Local Runtime & License Bridge (Track D)', () => {
  const savedEnv = { ...process.env };
  beforeEach(() => { process.env = { ...savedEnv }; });
  afterEach(() => { process.env = savedEnv; });

  it('isPrivateLanIp allows RFC1918/loopback and blocks public IPs', () => {
    for (const ip of ['127.0.0.1', '::1', '::ffff:192.168.1.50', '10.0.0.5', '172.16.0.1', '192.168.0.10']) {
      expect(isPrivateLanIp(ip)).toBe(true);
    }
    for (const ip of ['8.8.8.8', '172.32.0.1', '192.169.1.1', '']) {
      expect(isPrivateLanIp(ip)).toBe(false);
    }
  });

  it('evaluateLocalRouteGuard blocks legacy /api/* and /api/v2/impersonation/* in local mode', () => {
    expect(evaluateLocalRouteGuard('/api/sales/orders', { COBIL_LOCAL_MODE: 'true' })).toEqual({
      allowed: false, status: 410, code: 'DISABLED_IN_LOCAL_MODE', message: expect.any(String),
    });
    expect(evaluateLocalRouteGuard('/api/v2/impersonation/sessions', { COBIL_LOCAL_MODE: 'true' })).toEqual({
      allowed: false, status: 410, code: 'DISABLED_IN_LOCAL_MODE', message: expect.any(String),
    });
    expect(evaluateLocalRouteGuard('/api/v2/me/license', { COBIL_LOCAL_MODE: 'true' })).toEqual({ allowed: true });
    expect(evaluateLocalRouteGuard('/api/sales/orders', { COBIL_LOCAL_MODE: 'false' })).toEqual({ allowed: true });
  });

  it('proxy enforces LAN IP & local route guard when COBIL_LOCAL_MODE=true', async () => {
    process.env.COBIL_LOCAL_MODE = 'true';
    const pubReq = new NextRequest('http://localhost:3000/ko/login', {
      headers: { 'x-forwarded-for': '8.8.8.8' },
    });
    expect((await proxy(pubReq)).status).toBe(403);

    const legacyReq = new NextRequest('http://localhost:3000/api/legacy', {
      headers: { 'x-forwarded-for': '192.168.0.10' },
    });
    const legacyRes = await proxy(legacyReq);
    expect(legacyRes.status).toBe(410);
    expect((await legacyRes.json()).error.code).toBe('DISABLED_IN_LOCAL_MODE');

    const lanReq = new NextRequest('http://localhost:3000/ko/login', {
      headers: { 'x-forwarded-for': '192.168.0.10' },
    });
    expect((await proxy(lanReq)).status).toBe(200);
  });

  it('licenseClient verifies 48h offline ticket, handles SESSION_KICKED, D-N & readOnly', async () => {
    const { publicKey, privateKey } = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
    process.env.LICENSE_PUBLIC_KEY_PEM = await jose.exportSPKI(publicKey);
    process.env.LICENSE_SERVER_URL = 'http://license.invalid';
    const now = Date.UTC(2026, 10, 15, 0, 0, 0);
    const makeTicket = async (expOffsetSec: number, licExpOffsetDays: number) =>
      new jose.SignJWT({
        session_version: 1,
        device_fingerprint: 'dev-a',
        license_expires_at: new Date(now + licExpOffsetDays * DAY_MS).toISOString(),
        plan: 'LICENSE_3Y',
        sales_channel: 'DIRECT_MALL',
      })
        .setProtectedHeader({ alg: 'EdDSA' })
        .setSubject('user-1')
        .setIssuer('cobil-license-server')
        .setAudience('cobil-desktop')
        .setIssuedAt(Math.floor(now / 1000))
        .setExpirationTime(Math.floor(now / 1000) + expOffsetSec)
        .sign(privateKey);

    const validTicket = await makeTicket(48 * 3600, 45);
    const verified = await verifyOfflineTicketToken(validTicket, now + 47 * 3600_000);
    expect(verified.sub).toBe('user-1');

    const offlineFail = async () => { throw new Error('ECONNREFUSED'); };
    const statusOk = await getLicenseStatus({ ticket: validTicket, nowMs: now, fetchImpl: offlineFail });
    expect(statusOk.daysRemaining).toBe(45);
    expect(statusOk.dDayLabel).toBe('D-45');
    expect(statusOk.readOnly).toBe(false);
    expect(statusOk.alertStage).toBe('NONE');

    expect(computeAlertStage(30, false)).toBe('30D');
    expect(computeAlertStage(7, false)).toBe('7D');
    expect(computeAlertStage(1, false)).toBe('1D');
    expect(computeAlertStage(-1, true)).toBe('EXPIRED');

    const expiredLicTicket = await makeTicket(48 * 3600, -1);
    const expiredRes = await getLicenseStatus({ ticket: expiredLicTicket, nowMs: now, fetchImpl: offlineFail });
    expect(expiredRes.readOnly).toBe(true);
    expect(expiredRes.alertStage).toBe('EXPIRED');

    await expect(
      getLicenseStatus({ ticket: validTicket, nowMs: now + 49 * 3600_000, fetchImpl: offlineFail }),
    ).rejects.toBeInstanceOf(LicenseClientError);

    const kickedFetch = async () =>
      new Response(JSON.stringify({ ok: false, error: { code: 'SESSION_KICKED_BY_NEW_DEVICE', message: 'kicked' } }), { status: 401 });
    await expect(
      getLicenseStatus({ ticket: validTicket, nowMs: now, fetchImpl: kickedFetch }),
    ).rejects.toMatchObject({ code: 'SESSION_KICKED_BY_NEW_DEVICE' });
  });

  it('verifyAccessToken supports LICENSE_PUBLIC_KEY_PEM in local mode and preserves Supabase mode', async () => {
    const { publicKey, privateKey } = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
    delete process.env.SUPABASE_JWT_ISSUER;
    delete process.env.SUPABASE_JWKS_URL;
    delete process.env.AUTH_PUBLIC_KEY_PEM;
    process.env.COBIL_LOCAL_MODE = 'true';
    process.env.LICENSE_PUBLIC_KEY_PEM = await jose.exportSPKI(publicKey);
    process.env.LICENSE_JWT_ISSUER = 'cobil-license-server';

    const localToken = await new jose.SignJWT({ role: 'admin', email: 'local@cobil.kr' })
      .setProtectedHeader({ alg: 'EdDSA' })
      .setSubject('local-u1')
      .setIssuer('cobil-license-server')
      .setAudience('cobil-desktop')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    const user = await verifyAccessToken(localToken);
    expect(user.id).toBe('local-u1');
    expect(user.role).toBe('admin');

    const rsa = await jose.generateKeyPair('RS256');
    delete process.env.COBIL_LOCAL_MODE;
    process.env.AUTH_PUBLIC_KEY_PEM = await jose.exportSPKI(rsa.publicKey);
    process.env.SUPABASE_JWT_ISSUER = 'https://supa.test';
    const supaToken = await new jose.SignJWT({ email: 's@cobil.kr' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject('supa-u1')
      .setIssuer('https://supa.test')
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(rsa.privateKey);
    expect((await verifyAccessToken(supaToken)).id).toBe('supa-u1');
  });
});
