import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as jose from 'jose';
import { getLicenseStatus } from '../licenseClient';

const DAY_MS = 86_400_000;
const NOW = Date.UTC(2026, 10, 26, 0, 0, 0);

async function setupTicket() {
  const { publicKey, privateKey } = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
  process.env.LICENSE_PUBLIC_KEY_PEM = await jose.exportSPKI(publicKey);
  process.env.LICENSE_SERVER_URL = 'http://license.invalid';
  return new jose.SignJWT({
    session_version: 2,
    device_fingerprint: 'dev-a',
    license_expires_at: new Date(NOW + 100 * DAY_MS).toISOString(),
    plan: 'LICENSE_3Y',
    sales_channel: 'PROMO',
  })
    .setProtectedHeader({ alg: 'EdDSA' })
    .setSubject('user-1')
    .setIssuer('cobil-license-server')
    .setAudience('cobil-desktop')
    .setIssuedAt(Math.floor(NOW / 1000))
    .setExpirationTime(Math.floor(NOW / 1000) + 48 * 3600)
    .sign(privateKey);
}

const answer = (status: number, code: string, details?: Record<string, unknown>) => async () =>
  new Response(JSON.stringify({ ok: false, error: { code, message: code, details } }), { status });

describe('C-LIC1 license verify contract', () => {
  const savedEnv = { ...process.env };
  beforeEach(() => { process.env = { ...savedEnv }; });
  afterEach(() => { process.env = savedEnv; });

  it('rejects every 4xx verify answer instead of falling back to the offline ticket', async () => {
    const ticket = await setupTicket();
    const cases: Array<[number, string, Record<string, unknown> | undefined, string]> = [
      [409, 'SESSION_SUPERSEDED', undefined, 'SESSION_SUPERSEDED'],
      [403, 'LICENSE_INACTIVE', { reason: 'suspended' }, 'LICENSE_SUSPENDED'],
      [403, 'LICENSE_INACTIVE', { reason: 'not_found' }, 'LICENSE_INACTIVE'],
      [403, 'DEVICE_MISMATCH', undefined, 'DEVICE_MISMATCH'],
      [401, 'TOKEN_EXPIRED', undefined, 'INVALID_TOKEN'],
      [429, 'IP_BLOCKED', undefined, 'IP_BLOCKED'],
      [400, 'VALIDATION_ERROR', undefined, 'VALIDATION_ERROR'],
    ];
    for (const [status, code, details, expected] of cases) {
      await expect(
        getLicenseStatus({ ticket, nowMs: NOW, fetchImpl: answer(status, code, details) }),
      ).rejects.toMatchObject({ code: expected, statusCode: status });
    }
  });

  it('turns LICENSE_INACTIVE reason expired into an online read-only result', async () => {
    const ticket = await setupTicket();
    const res = await getLicenseStatus({
      ticket, nowMs: NOW, fetchImpl: answer(403, 'LICENSE_INACTIVE', { reason: 'expired', daysRemaining: -3 }),
    });
    expect(res).toMatchObject({ source: 'ONLINE', readOnly: true, active: false, daysRemaining: -3, dDayLabel: 'D+3', alertStage: 'EXPIRED' });
  });

  it('keeps the 48h offline ticket only for network errors and 5xx', async () => {
    const ticket = await setupTicket();
    const down = async () => { throw new Error('ECONNREFUSED'); };
    for (const fetchImpl of [down, answer(500, 'INTERNAL_ERROR'), answer(503, 'EMERGENCY_LOCKDOWN')]) {
      const res = await getLicenseStatus({ ticket, nowMs: NOW, fetchImpl });
      expect(res.source).toBe('OFFLINE_TICKET');
      expect(res.readOnly).toBe(false);
    }
  });

  it('fails closed on invalid/NaN online licenseExpiresAt and rejects clock rollback on offline ticket', async () => {
    const ticket = await setupTicket();
    const badExp = async () => new Response(JSON.stringify({ ok: true, data: { licenseExpiresAt: 'not-a-date', plan: 'LICENSE_3Y' } }), { status: 200 });
    await expect(getLicenseStatus({ ticket, nowMs: NOW, fetchImpl: badExp })).rejects.toMatchObject({ code: 'INVALID_TOKEN', statusCode: 502 });
    delete process.env.LICENSE_SERVER_URL;
    await expect(getLicenseStatus({ ticket, nowMs: NOW - 3_600_000 })).rejects.toMatchObject({ code: 'CLOCK_ROLLBACK', statusCode: 403 });
  });
});
