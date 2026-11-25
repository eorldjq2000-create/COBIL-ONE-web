import { randomUUID } from 'node:crypto';
import { verifyTotp } from './crypto.js';
import type { LicenseStore } from './store.js';
import { LicenseError, type AdminOperatorRecord, type OperatorStatus, type SensitiveAdminAction } from './types.js';

export interface VerifyStepUpOtpParams {
  store: LicenseStore;
  operatorId: string;
  action: SensitiveAdminAction;
  otpCode: string;
  targetId?: string;
  detail?: Record<string, unknown>;
  decryptSecret?: (enc: string) => string;
  now?: number;
}

const TEN_MIN_MS = 10 * 60_000;
const THIRTY_MIN_MS = 30 * 60_000;

export async function verifyAdminStepUpOtp(
  params: VerifyStepUpOtpParams,
): Promise<{ verified: true; operatorId: string; matchedStep: number }> {
  const now = params.now ?? Date.now();
  const decrypt = params.decryptSecret ?? ((enc: string) => enc);

  return params.store.withLock(async () => {
    const op = await params.store.getOperator(params.operatorId);
    if (!op) {
      throw new LicenseError('OPERATOR_NOT_FOUND', 'Admin operator not found', 401);
    }
    if (op.status === 'SUSPENDED') {
      throw new LicenseError('OPERATOR_SUSPENDED', 'Admin operator is suspended', 403);
    }
    if (op.otpLockedUntil !== null && op.otpLockedUntil > now) {
      throw new LicenseError('OTP_LOCKED', 'Admin OTP temporarily locked', 429, {
        lockedUntil: op.otpLockedUntil,
      });
    }

    const secret = decrypt(op.otpSecretEnc);
    const { valid, matchedStep } = verifyTotp(secret, params.otpCode, now);

    if (!valid || matchedStep === null) {
      const nextFails = op.otpFailCount + 1;
      let lockedUntil: number | null = null;
      let nextStatus: OperatorStatus = op.status;

      if (nextFails >= 15) {
        nextStatus = 'SUSPENDED';
      } else if (nextFails === 10) {
        lockedUntil = now + THIRTY_MIN_MS;
      } else if (nextFails === 5) {
        lockedUntil = now + TEN_MIN_MS;
      }

      const updated: AdminOperatorRecord = {
        ...op,
        otpFailCount: nextFails,
        otpLockedUntil: lockedUntil,
        status: nextStatus,
      };
      await params.store.upsertOperator(updated);

      if (nextFails >= 15) {
        await params.store.revokeOperatorSessions(op.operatorId);
        await params.store.insertAuditLog({
          id: randomUUID(),
          operatorId: op.operatorId,
          action: 'ADMIN_OTP_SUSPENDED',
          targetId: op.operatorId,
          detailJson: { failCount: nextFails, triggerAction: params.action },
          createdAt: now,
        });
        throw new LicenseError('OPERATOR_SUSPENDED', 'Operator suspended after 15 OTP failures', 403);
      }

      throw new LicenseError('OTP_INVALID', 'Invalid admin OTP code', 401, {
        failCount: nextFails,
        lockedUntil,
      });
    }

    if (op.lastUsedOtpStep !== null && matchedStep <= op.lastUsedOtpStep) {
      throw new LicenseError('OTP_REPLAY_DETECTED', 'OTP code already used for this step', 401);
    }

    const verifiedOp: AdminOperatorRecord = {
      ...op,
      otpFailCount: 0,
      otpLockedUntil: null,
      lastUsedOtpStep: matchedStep,
    };
    await params.store.upsertOperator(verifiedOp);
    await params.store.insertAuditLog({
      id: randomUUID(),
      operatorId: op.operatorId,
      action: params.action,
      targetId: params.targetId ?? null,
      detailJson: params.detail ?? {},
      createdAt: now,
    });

    return { verified: true as const, operatorId: op.operatorId, matchedStep };
  });
}
