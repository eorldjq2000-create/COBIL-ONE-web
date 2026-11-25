import { randomUUID } from 'node:crypto';
import { verifySecretScrypt } from '../crypto.js';
import type { LicenseStore } from '../store.js';
import { LicenseError, type AdminOperatorRecord } from '../types.js';

export interface UnlockAdminParams {
  store: LicenseStore;
  operatorId: string;
  recoveryCode: string;
  now?: number;
}

export async function unlockAdminByRecoveryCode(
  params: UnlockAdminParams,
): Promise<AdminOperatorRecord> {
  const now = params.now ?? Date.now();
  return params.store.withLock(async () => {
    const op = await params.store.getOperator(params.operatorId);
    if (!op) {
      throw new LicenseError('OPERATOR_NOT_FOUND', 'Admin operator not found', 404);
    }
    if (!verifySecretScrypt(params.recoveryCode, op.recoveryCodeHash)) {
      throw new LicenseError('INVALID_RECOVERY_CODE', 'Recovery code verification failed', 401);
    }
    const unlocked: AdminOperatorRecord = {
      ...op,
      status: 'ACTIVE',
      otpFailCount: 0,
      otpLockedUntil: null,
    };
    await params.store.upsertOperator(unlocked);
    await params.store.insertAuditLog({
      id: randomUUID(),
      operatorId: op.operatorId,
      action: 'ADMIN_UNLOCKED_BY_RECOVERY',
      targetId: op.operatorId,
      detailJson: {},
      createdAt: now,
    });
    return unlocked;
  });
}
