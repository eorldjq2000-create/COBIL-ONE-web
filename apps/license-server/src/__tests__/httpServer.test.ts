import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import type { AddressInfo } from 'node:net';
import {
  generateOfflineSigningKeys,
  generateTotp,
  hashSecretScrypt,
} from '../crypto.js';
import { InMemoryLicenseStore } from '../store.js';
import { LicenseService } from '../licenseService.js';
import { createLicenseHttpServer } from '../httpServer.js';

const BASE_TIME = Date.UTC(2026, 10, 1, 12, 0, 0);
const OTP_SECRET = 'JBSWY3DPEHPK3PXP';
const RECOVERY_CODE = 'REC-9999-XXXX';

describe('HTTP Server routes & error sanitization', () => {
  let baseUrl = '';
  let closeServer: (() => Promise<void>) | null = null;
  let now = BASE_TIME;
  let store: InMemoryLicenseStore;

  beforeEach(async () => {
    now = BASE_TIME;
    const keys = await generateOfflineSigningKeys();
    store = new InMemoryLicenseStore();
    await store.upsertOperator({
      operatorId: 'op-http',
      otpSecretEnc: OTP_SECRET,
      otpFailCount: 0,
      otpLockedUntil: null,
      lastUsedOtpStep: null,
      status: 'ACTIVE',
      recoveryCodeHash: hashSecretScrypt(RECOVERY_CODE),
      sessionVersion: 1,
    });
    await store.upsertManifest({
      version: '2.1.0',
      channel: 'stable',
      sha256: 'abc123',
      downloadUrl: 'https://dl.cobil.local/2.1.0',
      releaseNotes: 'Security update',
      publishedAt: new Date(now).toISOString(),
    });
    const service = new LicenseService(store, keys, () => now);
    const server = createLicenseHttpServer({ service, store, now: () => now });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    closeServer = () => new Promise<void>((res) => server.close(() => res()));
  });

  afterEach(async () => {
    if (closeServer) await closeServer();
    closeServer = null;
  });

  it('handles full API lifecycle, admin step-up endpoints, and redacts internal 500 errors', async () => {
    const otp1 = generateTotp(OTP_SECRET, now);
    const batchRes = await fetch(`${baseUrl}/api/v1/admin/codes/batch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-operator-id': 'op-http', 'x-admin-otp': otp1 },
      body: JSON.stringify({ batchId: 'B-HTTP', count: 3, salesChannel: 'DIRECT_MALL', externalOrderId: 'ORD-77' }),
    });
    expect(batchRes.status).toBe(201);
    const batchData = (await batchRes.json()) as { data: { codes: string[] } };
    const [code1, code2, code3] = batchData.data.codes;
    expect(code1).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);

    const trialRes = await fetch(`${baseUrl}/api/v1/license/trial`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: 'trial-user', companyHint: 'COBIL' }),
    });
    expect(trialRes.status).toBe(403);
    const trialJson = (await trialRes.json()) as { ok: boolean; error: { code: string } };
    expect(trialJson.error.code).toBe('TRIAL_DISABLED');

    const checkOkRes = await fetch(`${baseUrl}/api/v1/license/check-code`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: code1 }),
    });
    expect(checkOkRes.status).toBe(200);
    const checkOkJson = (await checkOkRes.json()) as { ok: boolean; data: { valid: boolean; status: string } };
    expect(checkOkJson.data.valid).toBe(true);
    expect(checkOkJson.data.status).toBe('UNUSED');

    const checkBadRes = await fetch(`${baseUrl}/api/v1/license/check-code`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'FAKE-FAKE-2345-6789' }),
    });
    expect(checkBadRes.status).toBe(404);

    const actRes = await fetch(`${baseUrl}/api/v1/license/activate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: 'http-user', code: code1, deviceFingerprint: 'dev-1' }),
    });
    expect(actRes.status).toBe(200);

    // Once activated at signup, the same code must be blocked on subsequent download/install checks.
    const reuseCheckRes = await fetch(`${baseUrl}/api/v1/license/check-code`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: code1 }),
    });
    expect(reuseCheckRes.status).toBe(409);
    const reuseJson = (await reuseCheckRes.json()) as { error: { code: string } };
    expect(reuseJson.error.code).toBe('CODE_ALREADY_ACTIVATED');

    const seatActRes = await fetch(`${baseUrl}/api/v1/license/activate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: 'seat-user-1', code: code3, companyHint: 'COBIL' }),
    });
    expect(seatActRes.status).toBe(200);

    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: 'http-user', deviceFingerprint: 'dev-1' }),
    });
    const loginData = (await loginRes.json()) as { data: { ticket: string } };

    // Login from new device kicks old ticket
    await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ userId: 'http-user', deviceFingerprint: 'dev-2' }),
    });
    const verifyOld = await fetch(`${baseUrl}/api/v1/auth/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: loginData.data.ticket, deviceFingerprint: 'dev-1' }),
    });
    expect(verifyOld.status).toBe(401);

    // Step-up revoke unused code2, extend license, reset device (advance 30s each step)
    now += 30_000;
    const revokeRes = await fetch(`${baseUrl}/api/v1/admin/codes/revoke`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-operator-id': 'op-http', 'x-admin-otp': generateTotp(OTP_SECRET, now) },
      body: JSON.stringify({ code: code2 }),
    });
    expect(revokeRes.status).toBe(200);

    now += 30_000;
    const extendRes = await fetch(`${baseUrl}/api/v1/admin/licenses/extend`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-operator-id': 'op-http', 'x-admin-otp': generateTotp(OTP_SECRET, now) },
      body: JSON.stringify({ userId: 'http-user', days: 30 }),
    });
    expect(extendRes.status).toBe(200);

    now += 30_000;
    const resetRes = await fetch(`${baseUrl}/api/v1/admin/devices/reset`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-operator-id': 'op-http', 'x-admin-otp': generateTotp(OTP_SECRET, now) },
      body: JSON.stringify({ userId: 'http-user' }),
    });
    expect(resetRes.status).toBe(200);

    const xferRes = await fetch(`${baseUrl}/api/v1/license/transfer-seat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fromUserId: 'seat-user-1', toUserId: 'seat-user-2', reason: 'Resigned', operatorId: 'op-http' }),
    });
    expect(xferRes.status).toBe(200);

    const searchRes = await fetch(`${baseUrl}/api/v1/admin/search?salesChannel=DIRECT_MALL&externalOrderId=ORD-77`, {
      headers: { 'x-operator-id': 'op-http' },
    });
    expect(searchRes.status).toBe(200);
    const searchJson = (await searchRes.json()) as { data: { users: Array<{ userId: string }> } };
    expect(searchJson.data.users[0].userId).toBe('http-user');

    const manifestRes = await fetch(`${baseUrl}/api/v1/updates/manifest?channel=stable`);
    expect(manifestRes.status).toBe(200);

    // Embedded /admin must be disabled (404) after splitting into standalone COBILONE admin
    expect((await fetch(`${baseUrl}/`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/admin`)).status).toBe(404);

    // Arbitrary X-Forwarded-For must NOT spoof lastIp
    await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '8.8.8.8' },
      body: JSON.stringify({ userId: 'http-user', deviceFingerprint: 'dev-2' }),
    });
    const licAfter = await store.getUserLicense('http-user');
    expect(licAfter?.lastIp).toBe('127.0.0.1');

    // Internal error must never leak raw message
    store.listUserLicenses = async () => {
      throw new Error('SECRET_DB_CONN_STRING_LEAK');
    };
    const leakRes = await fetch(`${baseUrl}/api/v1/admin/search?salesChannel=DIRECT_MALL`, {
      headers: { 'x-operator-id': 'op-http' },
    });
    expect(leakRes.status).toBe(500);
    const leakText = await leakRes.text();
    expect(leakText).not.toContain('SECRET_DB_CONN_STRING_LEAK');
  });
});
