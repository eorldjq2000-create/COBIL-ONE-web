import { describe, it, expect } from 'vitest';
import {
  generateOfflineSigningKeys,
  signOfflineTicket,
  verifyOfflineTicket,
  generateTotp,
  verifyTotp,
  hashSecretScrypt,
  verifySecretScrypt,
  escapeCsvCell,
} from '../crypto.js';
import { InMemoryLicenseStore } from '../store.js';
import { LicenseService } from '../licenseService.js';

const BASE_TIME = Date.UTC(2026, 10, 1, 0, 0, 0);
const DAY_MS = 86_400_000;

describe('crypto primitives', () => {
  it('signs and verifies 48h offline grace ticket and rejects expired ticket', async () => {
    const keys = await generateOfflineSigningKeys();
    const token = await signOfflineTicket(
      {
        sub: 'user-1',
        session_version: 2,
        device_fingerprint: 'fp-win-1',
        license_expires_at: new Date(BASE_TIME + 1095 * DAY_MS).toISOString(),
        plan: 'LICENSE_3Y',
        sales_channel: 'SMARTSTORE',
      },
      keys.privateKey,
      BASE_TIME,
    );

    const verified = await verifyOfflineTicket(token, keys.publicKey, {
      nowMs: BASE_TIME + 47 * 3600_000,
    });
    expect(verified.sub).toBe('user-1');
    expect(verified.session_version).toBe(2);
    expect(verified.sales_channel).toBe('SMARTSTORE');

    await expect(
      verifyOfflineTicket(token, keys.publicKey, { nowMs: BASE_TIME + 49 * 3600_000 }),
    ).rejects.toThrow();
  });

  it('verifies RFC 6238 TOTP across +-1 step window', () => {
    const secret = 'JBSWY3DPEHPK3PXP';
    const stepMs = 30_000;
    const code = generateTotp(secret, BASE_TIME);
    expect(code).toMatch(/^\d{6}$/);

    const prev = verifyTotp(secret, code, BASE_TIME - stepMs);
    const same = verifyTotp(secret, code, BASE_TIME);
    const next = verifyTotp(secret, code, BASE_TIME + stepMs);
    const far = verifyTotp(secret, code, BASE_TIME + 2 * stepMs);

    expect(prev.valid).toBe(true);
    expect(same.valid).toBe(true);
    expect(next.valid).toBe(true);
    expect(far.valid).toBe(false);
    expect(far.matchedStep).toBeNull();
  });

  it('hashes and verifies recovery codes with scrypt + timingSafeEqual and escapes CSV cells', () => {
    const hash = hashSecretScrypt('RECO-ABCD-1234');
    expect(verifySecretScrypt('RECO-ABCD-1234', hash)).toBe(true);
    expect(verifySecretScrypt('RECO-WRONG', hash)).toBe(false);

    expect(escapeCsvCell('=1+1')).toBe("'=1+1");
    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('-2+3')).toBe("'-2+3");
    expect(escapeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(escapeCsvCell('\tbad')).toBe("'\tbad");
    expect(escapeCsvCell('\rbad')).toBe('"\'\rbad"');
    expect(escapeCsvCell('SAFE,CELL')).toBe('"SAFE,CELL"');
  });
});

describe('LicenseService core lifecycle', () => {
  it('generates batches with SHA-256 hashes, formula-safe CSV, and activates + accumulates 3Y license', async () => {
    let now = BASE_TIME;
    const keys = await generateOfflineSigningKeys();
    const store = new InMemoryLicenseStore();
    const svc = new LicenseService(store, keys, () => now);

    const batch = await svc.createCodeBatch({
      batchId: 'BATCH-2026-11',
      count: 2,
      salesChannel: 'COUPANG',
      externalOrderId: '=ORDER-99',
      memo: 'VIP',
    });
    expect(batch.codes).toHaveLength(2);
    expect(batch.csv).toContain("'=ORDER-99");
    const storedCodes = await store.listCodes({ salesChannel: 'COUPANG' });
    expect(storedCodes).toHaveLength(2);
    expect(storedCodes[0].codeHash).not.toBe(batch.codes[0]);

    const trial = await svc.startTrial({ userId: 'u-1', companyHint: 'COBIL', ip: '1.2.3.4' });
    expect(trial.plan).toBe('TRIAL_14D');
    expect(trial.daysRemaining).toBe(14);
    await expect(svc.startTrial({ userId: 'u-1' })).rejects.toMatchObject({ code: 'TRIAL_ALREADY_USED' });

    now += 4 * DAY_MS; // 10 days remaining on trial
    const act1 = await svc.activateCode({
      userId: 'u-1',
      code: batch.codes[0],
      ip: '5.6.7.8',
    });
    expect(act1.userLicense.plan).toBe('LICENSE_3Y');
    expect(act1.daysRemaining).toBe(1105);
    expect(act1.userLicense.lastIp).toBe('5.6.7.8');
  });

  it('enforces 7-day unused refund revocation and rejects activated or expired window', async () => {
    let now = BASE_TIME;
    const keys = await generateOfflineSigningKeys();
    const store = new InMemoryLicenseStore();
    const svc = new LicenseService(store, keys, () => now);

    const batch = await svc.createCodeBatch({
      batchId: 'BATCH-REF',
      count: 3,
      salesChannel: 'SMARTSTORE',
    });

    await svc.activateCode({ userId: 'u-act', code: batch.codes[0] });
    await expect(svc.revokeUnusedCode({ code: batch.codes[0] })).rejects.toMatchObject({
      code: 'CODE_ALREADY_ACTIVATED',
    });

    now += 6 * DAY_MS;
    const revoked = await svc.revokeUnusedCode({ code: batch.codes[1] });
    expect(revoked.status).toBe('REVOKED');
    await expect(svc.activateCode({ userId: 'u-2', code: batch.codes[1] })).rejects.toMatchObject({
      code: 'CODE_REVOKED',
    });

    now += 2 * DAY_MS; // 8 days since purchase
    await expect(svc.revokeUnusedCode({ code: batch.codes[2] })).rejects.toMatchObject({
      code: 'REFUND_WINDOW_EXPIRED',
    });
  });

  it('kicks previous device session on new device login and handles seat transfer + expiry D-day', async () => {
    let now = BASE_TIME;
    const keys = await generateOfflineSigningKeys();
    const store = new InMemoryLicenseStore();
    const svc = new LicenseService(store, keys, () => now);

    await svc.startTrial({ userId: 'emp-old', companyHint: 'ACME' });
    const login1 = await svc.loginDevice({ userId: 'emp-old', deviceFingerprint: 'dev-A', ip: '10.0.0.1' });
    const login2 = await svc.loginDevice({ userId: 'emp-old', deviceFingerprint: 'dev-B', ip: '10.0.0.2' });

    expect(login2.sessionVersion).toBe(login1.sessionVersion + 1);
    await expect(
      svc.verifySessionToken({ token: login1.ticket, deviceFingerprint: 'dev-A' }),
    ).rejects.toMatchObject({ code: 'SESSION_KICKED_BY_NEW_DEVICE', statusCode: 401 });

    const ok2 = await svc.verifySessionToken({ token: login2.ticket, deviceFingerprint: 'dev-B' });
    expect(ok2.valid).toBe(true);

    now += 1 * DAY_MS; // still within 48h ticket TTL, 13 days left on trial
    const xfer = await svc.transferSeat({
      fromUserId: 'emp-old',
      toUserId: 'emp-new',
      reason: 'Resignation handoff',
      operatorId: 'op-1',
    });
    expect(xfer.transferredDays).toBe(13);
    await expect(
      svc.verifySessionToken({ token: login2.ticket, deviceFingerprint: 'dev-B' }),
    ).rejects.toMatchObject({ code: 'LICENSE_SUSPENDED' });

    now += 13 * DAY_MS - 1000; // 1s before emp-new license expires
    const loginNew = await svc.loginDevice({ userId: 'emp-new', deviceFingerprint: 'dev-C' });
    now += 36 * 3600_000; // 1.5 days later (<48h ticket TTL, ~1.5d past license expiry)
    await expect(
      svc.verifySessionToken({ token: loginNew.ticket, deviceFingerprint: 'dev-C' }),
    ).rejects.toMatchObject({ code: 'LICENSE_EXPIRED', details: { daysRemaining: -2, dDayLabel: 'D+2' } });
  });
});
