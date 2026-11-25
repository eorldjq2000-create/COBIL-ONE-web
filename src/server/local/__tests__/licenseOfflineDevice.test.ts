import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as jose from 'jose';
import { getLicenseStatus } from '../licenseClient';

const NOW = Date.UTC(2026, 10, 26, 0, 0, 0);

async function ticketFor(device: string): Promise<string> {
  const { publicKey, privateKey } = await jose.generateKeyPair('EdDSA', { crv: 'Ed25519' });
  process.env.LICENSE_PUBLIC_KEY_PEM = await jose.exportSPKI(publicKey);
  delete process.env.LICENSE_SERVER_URL;
  return new jose.SignJWT({
    session_version: 1,
    device_fingerprint: device,
    license_expires_at: new Date(NOW + 30 * 86_400_000).toISOString(),
    plan: 'LICENSE_3Y',
  })
    .setProtectedHeader({ alg: 'EdDSA' })
    .setSubject('user-1')
    .setIssuer('cobil-license-server')
    .setAudience('cobil-desktop')
    .setIssuedAt(Math.floor(NOW / 1000))
    .setExpirationTime(Math.floor(NOW / 1000) + 48 * 3600)
    .sign(privateKey);
}

describe('C-LIC3 offline ticket is bound to this PC', () => {
  const savedEnv = { ...process.env };
  beforeEach(() => { process.env = { ...savedEnv }; });
  afterEach(() => { process.env = savedEnv; });

  it('rejects an offline ticket issued for another device fingerprint', async () => {
    const ticket = await ticketFor('dev-other');
    await expect(getLicenseStatus({ ticket, deviceFingerprint: 'dev-this', nowMs: NOW }))
      .rejects.toMatchObject({ code: 'DEVICE_MISMATCH', statusCode: 403 });
  });

  it('accepts an offline ticket issued for this device fingerprint', async () => {
    const ticket = await ticketFor('dev-this');
    const res = await getLicenseStatus({ ticket, deviceFingerprint: 'dev-this', nowMs: NOW });
    expect(res).toMatchObject({ source: 'OFFLINE_TICKET', user_id: 'user-1', readOnly: false });
  });
});
