import { randomUUID } from 'node:crypto';
import {
  signOfflineTicket,
  verifyOfflineTicket,
  type OfflineSigningKeys,
} from './crypto.js';
import { computeDaysRemaining, DAY_MS, formatDDayLabel } from './licenseHelpers.js';
import type { LicenseStore } from './store.js';
import { LicenseError, type SeatTransferRecord, type UserLicenseRecord } from './types.js';

export async function startTrialOp(
  store: LicenseStore,
  now: number,
  input: { userId: string; companyHint?: string; deviceFingerprint?: string; ip?: string },
) {
  return store.withLock(async () => {
    const existing = await store.getUserLicense(input.userId);
    if (existing) {
      throw new LicenseError('TRIAL_ALREADY_USED', 'Trial or license already exists', 409);
    }
    const record: UserLicenseRecord = {
      userId: input.userId,
      companyHint: input.companyHint ?? null,
      plan: 'TRIAL_14D',
      expiresAt: now + 14 * DAY_MS,
      activeSessionVersion: 1,
      activeDeviceFingerprint: input.deviceFingerprint ?? null,
      lastSeenAt: now,
      lastIp: input.ip ?? null,
      lastSalesChannel: null,
      status: 'ACTIVE',
    };
    await store.upsertUserLicense(record);
    const daysRemaining = computeDaysRemaining(record.expiresAt, now);
    return { ...record, daysRemaining, dDayLabel: formatDDayLabel(daysRemaining) };
  });
}

export async function transferSeatOp(
  store: LicenseStore,
  now: number,
  input: {
    fromUserId: string;
    toUserId: string;
    reason: string;
    operatorId: string;
    companyHint?: string;
  },
) {
  return store.withLock(async () => {
    const fromUser = await store.getUserLicense(input.fromUserId);
    if (!fromUser) throw new LicenseError('USER_NOT_FOUND', 'Departing user not found', 404);
    if (fromUser.status === 'SUSPENDED') {
      throw new LicenseError('LICENSE_SUSPENDED', 'Departing user license suspended', 403);
    }
    if (fromUser.expiresAt <= now) {
      throw new LicenseError('LICENSE_EXPIRED', 'No remaining days to transfer', 403);
    }

    const remainingMs = fromUser.expiresAt - now;
    const transferredDays = computeDaysRemaining(fromUser.expiresAt, now);
    const updatedFrom: UserLicenseRecord = {
      ...fromUser,
      status: 'SUSPENDED',
      expiresAt: now,
      activeSessionVersion: fromUser.activeSessionVersion + 1,
      activeDeviceFingerprint: null,
    };
    const existingTo = await store.getUserLicense(input.toUserId);
    const toBase = existingTo ? Math.max(existingTo.expiresAt, now) : now;
    const updatedTo: UserLicenseRecord = {
      userId: input.toUserId,
      companyHint: input.companyHint ?? fromUser.companyHint ?? existingTo?.companyHint ?? null,
      plan: fromUser.plan,
      expiresAt: toBase + remainingMs,
      activeSessionVersion: (existingTo?.activeSessionVersion ?? 0) + 1,
      activeDeviceFingerprint: null,
      lastSeenAt: existingTo?.lastSeenAt ?? null,
      lastIp: existingTo?.lastIp ?? null,
      lastSalesChannel: fromUser.lastSalesChannel ?? existingTo?.lastSalesChannel ?? null,
      status: 'ACTIVE',
    };
    const transfer: SeatTransferRecord = {
      id: randomUUID(),
      companyHint: updatedTo.companyHint,
      fromUserId: input.fromUserId,
      toUserId: input.toUserId,
      transferredDays,
      transferredAt: now,
      reason: input.reason,
      operatorId: input.operatorId,
    };
    await store.upsertUserLicense(updatedFrom);
    await store.upsertUserLicense(updatedTo);
    await store.insertSeatTransfer(transfer);
    return { transfer, fromUser: updatedFrom, toUser: updatedTo, transferredDays };
  });
}

export async function loginDeviceOp(
  store: LicenseStore,
  keys: OfflineSigningKeys,
  now: number,
  input: { userId: string; deviceFingerprint: string; ip?: string },
) {
  const updated = await store.withLock(async () => {
    const user = await store.getUserLicense(input.userId);
    if (!user) throw new LicenseError('USER_NOT_FOUND', 'User license not found', 404);
    if (user.status === 'SUSPENDED') throw new LicenseError('LICENSE_SUSPENDED', 'License suspended', 403);
    const daysRemaining = computeDaysRemaining(user.expiresAt, now);
    if (user.expiresAt <= now) {
      await store.upsertUserLicense({ ...user, status: 'EXPIRED' });
      throw new LicenseError('LICENSE_EXPIRED', 'License expired', 403, {
        daysRemaining,
        dDayLabel: formatDDayLabel(daysRemaining),
      });
    }
    const next: UserLicenseRecord = {
      ...user,
      activeSessionVersion: user.activeSessionVersion + 1,
      activeDeviceFingerprint: input.deviceFingerprint,
      lastSeenAt: now,
      lastIp: input.ip ?? user.lastIp,
    };
    await store.upsertUserLicense(next);
    return next;
  });

  const ticket = await signOfflineTicket(
    {
      sub: updated.userId,
      session_version: updated.activeSessionVersion,
      device_fingerprint: input.deviceFingerprint,
      license_expires_at: new Date(updated.expiresAt).toISOString(),
      plan: updated.plan,
      sales_channel: updated.lastSalesChannel,
    },
    keys.privateKey,
    now,
  );
  const daysRemaining = computeDaysRemaining(updated.expiresAt, now);
  return {
    ticket,
    sessionVersion: updated.activeSessionVersion,
    expiresAt: now + 48 * 3600_000,
    licenseExpiresAt: updated.expiresAt,
    daysRemaining,
    dDayLabel: formatDDayLabel(daysRemaining),
    plan: updated.plan,
  };
}

export async function verifySessionTokenOp(
  store: LicenseStore,
  keys: OfflineSigningKeys,
  now: number,
  input: { token: string; deviceFingerprint?: string; ip?: string },
) {
  let claims;
  try {
    claims = await verifyOfflineTicket(input.token, keys.publicKey, { nowMs: now });
  } catch {
    throw new LicenseError('INVALID_TOKEN', 'Invalid or expired offline grace ticket', 401);
  }

  return store.withLock(async () => {
    const user = await store.getUserLicense(claims.sub);
    if (!user) throw new LicenseError('INVALID_TOKEN', 'License record not found', 401);
    if (user.status === 'SUSPENDED') throw new LicenseError('LICENSE_SUSPENDED', 'License suspended', 403);
    if (
      user.activeSessionVersion !== claims.session_version ||
      user.activeDeviceFingerprint !== claims.device_fingerprint ||
      (input.deviceFingerprint && user.activeDeviceFingerprint !== input.deviceFingerprint)
    ) {
      throw new LicenseError('SESSION_KICKED_BY_NEW_DEVICE', 'Session replaced by newer device login', 401);
    }
    const daysRemaining = computeDaysRemaining(user.expiresAt, now);
    const dDayLabel = formatDDayLabel(daysRemaining);
    if (user.expiresAt <= now) {
      await store.upsertUserLicense({ ...user, status: 'EXPIRED' });
      throw new LicenseError('LICENSE_EXPIRED', 'License expired', 403, { daysRemaining, dDayLabel });
    }
    await store.upsertUserLicense({ ...user, lastSeenAt: now, lastIp: input.ip ?? user.lastIp });
    return {
      valid: true as const,
      userId: user.userId,
      sessionVersion: user.activeSessionVersion,
      deviceFingerprint: user.activeDeviceFingerprint,
      plan: user.plan,
      salesChannel: user.lastSalesChannel,
      licenseExpiresAt: user.expiresAt,
      daysRemaining,
      dDayLabel,
    };
  });
}
