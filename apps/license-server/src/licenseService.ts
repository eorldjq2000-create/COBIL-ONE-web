import type { OfflineSigningKeys } from './crypto.js';
import {
  activateCodeOp,
  checkCodeOp,
  createCodeBatchOp,
  revokeUnusedCodeOp,
} from './codeLifecycleService.js';
import { computeDaysRemaining, DAY_MS, formatDDayLabel } from './licenseHelpers.js';
import {
  loginDeviceOp,
  startTrialOp,
  transferSeatOp,
  verifySessionTokenOp,
} from './sessionLicenseService.js';
import type { LicenseStore } from './store.js';
import {
  LicenseError,
  type ReleaseManifestRecord,
  type SalesChannel,
  type UserLicenseRecord,
} from './types.js';

export class LicenseService {
  constructor(
    private readonly store: LicenseStore,
    private readonly keys: OfflineSigningKeys,
    private readonly now: () => number = Date.now,
  ) {}

  createCodeBatch(input: Parameters<typeof createCodeBatchOp>[2]) {
    return createCodeBatchOp(this.store, this.now(), input);
  }

  startTrial(input: Parameters<typeof startTrialOp>[2]) {
    return startTrialOp(this.store, this.now(), input);
  }

  activateCode(input: Parameters<typeof activateCodeOp>[2]) {
    return activateCodeOp(this.store, this.now(), input);
  }

  checkCode(input: Parameters<typeof checkCodeOp>[1]) {
    return checkCodeOp(this.store, input);
  }

  revokeUnusedCode(input: Parameters<typeof revokeUnusedCodeOp>[2]) {
    return revokeUnusedCodeOp(this.store, this.now(), input);
  }

  transferSeat(input: Parameters<typeof transferSeatOp>[2]) {
    return transferSeatOp(this.store, this.now(), input);
  }

  loginDevice(input: Parameters<typeof loginDeviceOp>[3]) {
    return loginDeviceOp(this.store, this.keys, this.now(), input);
  }

  verifySessionToken(input: Parameters<typeof verifySessionTokenOp>[3]) {
    return verifySessionTokenOp(this.store, this.keys, this.now(), input);
  }

  async extendLicense(input: { userId: string; days: number }) {
    const now = this.now();
    return this.store.withLock(async () => {
      const user = await this.store.getUserLicense(input.userId);
      if (!user) throw new LicenseError('USER_NOT_FOUND', 'User license not found', 404);
      const base = Math.max(user.expiresAt, now);
      const next: UserLicenseRecord = { ...user, expiresAt: base + input.days * DAY_MS, status: 'ACTIVE' };
      await this.store.upsertUserLicense(next);
      const daysRemaining = computeDaysRemaining(next.expiresAt, now);
      return { ...next, daysRemaining, dDayLabel: formatDDayLabel(daysRemaining) };
    });
  }

  async resetDevice(input: { userId: string }): Promise<UserLicenseRecord> {
    return this.store.withLock(async () => {
      const user = await this.store.getUserLicense(input.userId);
      if (!user) throw new LicenseError('USER_NOT_FOUND', 'User license not found', 404);
      const next: UserLicenseRecord = {
        ...user,
        activeDeviceFingerprint: null,
        activeSessionVersion: user.activeSessionVersion + 1,
      };
      await this.store.upsertUserLicense(next);
      return next;
    });
  }

  async searchAdmin(filter: {
    salesChannel?: SalesChannel;
    externalOrderId?: string;
    userId?: string;
    companyHint?: string;
  }) {
    const now = this.now();
    const codes = await this.store.listCodes({
      salesChannel: filter.salesChannel,
      externalOrderId: filter.externalOrderId,
    });
    let users = await this.store.listUserLicenses({
      salesChannel: filter.salesChannel,
      userId: filter.userId,
      companyHint: filter.companyHint,
    });
    if (filter.externalOrderId && !filter.userId) {
      const orderUsers = new Set(codes.map((c) => c.activatedUserId).filter(Boolean));
      users = users.filter((u) => orderUsers.has(u.userId));
    }
    return {
      users: users.map((u) => {
        const daysRemaining = computeDaysRemaining(u.expiresAt, now);
        return { ...u, daysRemaining, dDayLabel: formatDDayLabel(daysRemaining) };
      }),
      codes,
    };
  }

  async getLatestManifest(channel = 'stable'): Promise<ReleaseManifestRecord> {
    const manifest = await this.store.getLatestManifest(channel);
    if (!manifest) throw new LicenseError('MANIFEST_NOT_FOUND', 'Release manifest not found', 404);
    return manifest;
  }
}
