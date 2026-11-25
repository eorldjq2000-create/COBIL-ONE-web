import { randomUUID } from 'node:crypto';
import {
  buildBatchCsv,
  computeDaysRemaining,
  DAY_MS,
  formatDDayLabel,
  generatePlainLicenseCode,
  hashLicenseCode,
} from './licenseHelpers.js';
import type { LicenseStore } from './store.js';
import {
  LicenseError,
  type LicenseCodeRecord,
  type SalesChannel,
  type UserLicenseRecord,
} from './types.js';

export async function createCodeBatchOp(
  store: LicenseStore,
  nowMs: number,
  input: {
    batchId: string;
    count: number;
    salesChannel: SalesChannel;
    externalOrderId?: string;
    memo?: string;
    durationDays?: number;
    purchasedAt?: number | string;
  },
) {
  const purchasedAt =
    typeof input.purchasedAt === 'number'
      ? input.purchasedAt
      : input.purchasedAt
        ? Date.parse(input.purchasedAt)
        : nowMs;
  const durationDays = input.durationDays ?? 1095;
  const items: Array<{ plainCode: string; record: LicenseCodeRecord }> = [];

  for (let i = 0; i < input.count; i++) {
    const plainCode = generatePlainLicenseCode();
    items.push({
      plainCode,
      record: {
        id: randomUUID(),
        codeHash: hashLicenseCode(plainCode),
        codePrefix: plainCode.slice(0, 9),
        batchId: input.batchId,
        salesChannel: input.salesChannel,
        externalOrderId: input.externalOrderId ?? null,
        memo: input.memo ?? null,
        status: 'UNUSED',
        durationDays,
        purchasedAt,
        activatedAt: null,
        expiresAt: null,
        activatedUserId: null,
        createdAt: nowMs,
      },
    });
  }

  await store.withLock(() => store.insertCodes(items.map((x) => x.record)));
  return {
    batchId: input.batchId,
    count: items.length,
    codes: items.map((x) => x.plainCode),
    csv: buildBatchCsv(items),
  };
}

export async function activateCodeOp(
  store: LicenseStore,
  now: number,
  input: {
    userId: string;
    code: string;
    companyHint?: string;
    deviceFingerprint?: string;
    ip?: string;
  },
) {
  const codeHash = hashLicenseCode(input.code);
  return store.withLock(async () => {
    const codeRec = await store.findCodeByHash(codeHash);
    if (!codeRec) throw new LicenseError('CODE_NOT_FOUND', 'License code not found', 404);
    if (codeRec.status === 'REVOKED') throw new LicenseError('CODE_REVOKED', 'License code revoked', 403);
    if (codeRec.status === 'ACTIVATED') throw new LicenseError('CODE_ALREADY_ACTIVATED', 'Code already used', 409);
    if (codeRec.status === 'EXPIRED') throw new LicenseError('CODE_EXPIRED', 'Code expired', 403);

    const existing = await store.getUserLicense(input.userId);
    if (existing?.status === 'SUSPENDED') {
      throw new LicenseError('LICENSE_SUSPENDED', 'User license is suspended', 403);
    }

    const baseMs = existing ? Math.max(existing.expiresAt, now) : now;
    const newExpiresAt = baseMs + codeRec.durationDays * DAY_MS;
    const updatedCode: LicenseCodeRecord = {
      ...codeRec,
      status: 'ACTIVATED',
      activatedAt: now,
      expiresAt: newExpiresAt,
      activatedUserId: input.userId,
    };
    const updatedUser: UserLicenseRecord = {
      userId: input.userId,
      companyHint: input.companyHint ?? existing?.companyHint ?? null,
      plan: 'LICENSE_3Y',
      expiresAt: newExpiresAt,
      activeSessionVersion: existing ? existing.activeSessionVersion : 1,
      activeDeviceFingerprint: input.deviceFingerprint ?? existing?.activeDeviceFingerprint ?? null,
      lastSeenAt: now,
      lastIp: input.ip ?? existing?.lastIp ?? null,
      lastSalesChannel: codeRec.salesChannel,
      status: 'ACTIVE',
    };
    await store.updateCode(updatedCode);
    await store.upsertUserLicense(updatedUser);
    const daysRemaining = computeDaysRemaining(newExpiresAt, now);
    return {
      userLicense: updatedUser,
      expiresAt: newExpiresAt,
      daysRemaining,
      dDayLabel: formatDDayLabel(daysRemaining),
      accumulatedFromExisting: Boolean(existing && existing.expiresAt > now),
    };
  });
}

export async function revokeUnusedCodeOp(
  store: LicenseStore,
  now: number,
  input: { code: string },
): Promise<LicenseCodeRecord> {
  const codeHash = hashLicenseCode(input.code);
  return store.withLock(async () => {
    const codeRec = await store.findCodeByHash(codeHash);
    if (!codeRec) throw new LicenseError('CODE_NOT_FOUND', 'License code not found', 404);
    if (codeRec.status === 'ACTIVATED') {
      throw new LicenseError('CODE_ALREADY_ACTIVATED', 'Activated codes cannot be revoked', 409);
    }
    if (codeRec.status !== 'UNUSED') {
      throw new LicenseError('CODE_NOT_REVOCABLE', 'Code is not in UNUSED state', 403);
    }
    if (now - codeRec.purchasedAt > 7 * DAY_MS) {
      throw new LicenseError('REFUND_WINDOW_EXPIRED', 'Refund revocation window (7 days) expired', 403);
    }
    const revoked: LicenseCodeRecord = { ...codeRec, status: 'REVOKED' };
    await store.updateCode(revoked);
    return revoked;
  });
}

export async function checkCodeOp(
  store: LicenseStore,
  input: { code: string },
): Promise<{ valid: true; status: LicenseCodeRecord['status']; durationDays: number }> {
  const codeHash = hashLicenseCode(input.code);
  const codeRec = await store.findCodeByHash(codeHash);
  if (!codeRec) throw new LicenseError('CODE_NOT_FOUND', 'License code not found', 404);
  if (codeRec.status === 'REVOKED') throw new LicenseError('CODE_REVOKED', 'License code revoked', 403);
  if (codeRec.status === 'EXPIRED') throw new LicenseError('CODE_EXPIRED', 'Code expired', 403);
  if (codeRec.status === 'ACTIVATED') {
    throw new LicenseError(
      'CODE_ALREADY_ACTIVATED',
      'License code already registered and cannot be reused for download/install',
      409,
    );
  }
  return {
    valid: true,
    status: codeRec.status,
    durationDays: codeRec.durationDays,
  };
}
