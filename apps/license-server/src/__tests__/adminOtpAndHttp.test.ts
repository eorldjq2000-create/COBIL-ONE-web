import { describe, it, expect } from 'vitest';
import { generateTotp, hashSecretScrypt } from '../crypto.js';
import { InMemoryLicenseStore } from '../store.js';
import { verifyAdminStepUpOtp } from '../adminOtpGuard.js';
import { unlockAdminByRecoveryCode } from '../cli/unlockAdmin.js';

const BASE_TIME = Date.UTC(2026, 10, 1, 12, 0, 0);
const OTP_SECRET = 'JBSWY3DPEHPK3PXP';
const RECOVERY_CODE = 'REC-9999-XXXX';

describe('Admin Step-Up OTP Guard & Recovery CLI', () => {
  it('enforces replay protection, 5/10/15 lockout escalation, and recovery unlock', async () => {
    let now = BASE_TIME;
    const store = new InMemoryLicenseStore();
    await store.upsertOperator({
      operatorId: 'admin-1',
      otpSecretEnc: OTP_SECRET,
      otpFailCount: 0,
      otpLockedUntil: null,
      lastUsedOtpStep: null,
      status: 'ACTIVE',
      recoveryCodeHash: hashSecretScrypt(RECOVERY_CODE),
      sessionVersion: 1,
    });

    const validCode = generateTotp(OTP_SECRET, now);
    const res1 = await verifyAdminStepUpOtp({
      store,
      operatorId: 'admin-1',
      action: 'BATCH_CODES',
      otpCode: validCode,
      now,
    });
    expect(res1.verified).toBe(true);

    // Replay same 30s step must fail
    await expect(
      verifyAdminStepUpOtp({ store, operatorId: 'admin-1', action: 'BATCH_CODES', otpCode: validCode, now }),
    ).rejects.toMatchObject({ code: 'OTP_REPLAY_DETECTED', statusCode: 401 });

    // 5 failures -> 10 min lock
    for (let i = 0; i < 5; i++) {
      await expect(
        verifyAdminStepUpOtp({ store, operatorId: 'admin-1', action: 'EXTEND_LICENSE', otpCode: '000000', now }),
      ).rejects.toMatchObject({ code: 'OTP_INVALID' });
    }
    let op = await store.getOperator('admin-1');
    expect(op?.otpFailCount).toBe(5);
    expect(op?.otpLockedUntil).toBe(now + 10 * 60_000);
    await expect(
      verifyAdminStepUpOtp({ store, operatorId: 'admin-1', action: 'EXTEND_LICENSE', otpCode: '000000', now }),
    ).rejects.toMatchObject({ code: 'OTP_LOCKED', statusCode: 429 });

    // Advance past 10m lock -> 5 more failures (total 10) -> 30 min lock
    now += 11 * 60_000;
    for (let i = 0; i < 5; i++) {
      await expect(
        verifyAdminStepUpOtp({ store, operatorId: 'admin-1', action: 'RESET_DEVICE', otpCode: '000000', now }),
      ).rejects.toMatchObject({ code: 'OTP_INVALID' });
    }
    op = await store.getOperator('admin-1');
    expect(op?.otpFailCount).toBe(10);
    expect(op?.otpLockedUntil).toBe(now + 30 * 60_000);

    // Advance past 30m lock -> 4 failures (11..14) + 15th -> SUSPENDED + revoke sessions + audit
    now += 31 * 60_000;
    for (let i = 0; i < 4; i++) {
      await expect(
        verifyAdminStepUpOtp({ store, operatorId: 'admin-1', action: 'REVOKE_CODE', otpCode: '000000', now }),
      ).rejects.toMatchObject({ code: 'OTP_INVALID' });
    }
    await expect(
      verifyAdminStepUpOtp({ store, operatorId: 'admin-1', action: 'REVOKE_CODE', otpCode: '000000', now }),
    ).rejects.toMatchObject({ code: 'OPERATOR_SUSPENDED', statusCode: 403 });

    op = await store.getOperator('admin-1');
    expect(op?.status).toBe('SUSPENDED');
    expect(op?.sessionVersion).toBe(2);
    const logs = await store.listAuditLogs('admin-1');
    expect(logs.some((l) => l.action === 'ADMIN_OTP_SUSPENDED')).toBe(true);

    // Wrong recovery code fails; right recovery code unlocks
    await expect(
      unlockAdminByRecoveryCode({ store, operatorId: 'admin-1', recoveryCode: 'BAD', now }),
    ).rejects.toMatchObject({ code: 'INVALID_RECOVERY_CODE' });

    const unlocked = await unlockAdminByRecoveryCode({
      store,
      operatorId: 'admin-1',
      recoveryCode: RECOVERY_CODE,
      now,
    });
    expect(unlocked.status).toBe('ACTIVE');
    expect(unlocked.otpFailCount).toBe(0);

    // Successful OTP resets counter after lock expires
    now += 60_000;
    const stepOtp = generateTotp(OTP_SECRET, now);
    await verifyAdminStepUpOtp({ store, operatorId: 'admin-1', action: 'EXTEND_LICENSE', otpCode: stepOtp, now });
    op = await store.getOperator('admin-1');
    expect(op?.otpFailCount).toBe(0);
    expect(op?.otpLockedUntil).toBeNull();
  });
});
