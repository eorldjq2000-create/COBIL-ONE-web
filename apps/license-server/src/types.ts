export type SalesChannel = 'SMARTSTORE' | 'COUPANG' | 'DIRECT_MALL' | 'B2B' | 'PROMO';
export type CodeStatus = 'UNUSED' | 'ACTIVATED' | 'EXPIRED' | 'REVOKED';
export type LicensePlan = 'TRIAL_14D' | 'LICENSE_3Y';
export type LicenseStatus = 'ACTIVE' | 'EXPIRED' | 'SUSPENDED';
export type OperatorStatus = 'ACTIVE' | 'SUSPENDED';

export type SensitiveAdminAction =
  | 'EXTEND_LICENSE'
  | 'BATCH_CODES'
  | 'REVOKE_CODE'
  | 'RESET_DEVICE'
  | 'UPDATE_OPERATOR';

export interface LicenseCodeRecord {
  id: string;
  codeHash: string;
  codePrefix: string;
  batchId: string;
  salesChannel: SalesChannel;
  externalOrderId: string | null;
  memo: string | null;
  status: CodeStatus;
  durationDays: number;
  purchasedAt: number;
  activatedAt: number | null;
  expiresAt: number | null;
  activatedUserId: string | null;
  createdAt: number;
}

export interface UserLicenseRecord {
  userId: string;
  companyHint: string | null;
  plan: LicensePlan;
  expiresAt: number;
  activeSessionVersion: number;
  activeDeviceFingerprint: string | null;
  lastSeenAt: number | null;
  lastIp: string | null;
  lastSalesChannel: SalesChannel | null;
  status: LicenseStatus;
}

export interface SeatTransferRecord {
  id: string;
  companyHint: string | null;
  fromUserId: string;
  toUserId: string;
  transferredDays: number;
  transferredAt: number;
  reason: string;
  operatorId: string;
}

export interface AdminOperatorRecord {
  operatorId: string;
  otpSecretEnc: string;
  otpFailCount: number;
  otpLockedUntil: number | null;
  lastUsedOtpStep: number | null;
  status: OperatorStatus;
  recoveryCodeHash: string;
  sessionVersion: number;
}

export interface AuditLogRecord {
  id: string;
  operatorId: string;
  action: string;
  targetId: string | null;
  detailJson: Record<string, unknown>;
  createdAt: number;
}

export interface ReleaseManifestRecord {
  version: string;
  channel: string;
  sha256: string;
  downloadUrl: string;
  releaseNotes: string;
  publishedAt: string;
}

export class LicenseError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: string,
    message: string,
    statusCode = 400,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'LicenseError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}
