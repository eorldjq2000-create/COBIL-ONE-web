import { getAuth } from 'firebase-admin/auth';
import { adminDb, getAdminApp } from '@/lib/firebase-admin';
import { hashBackupCode, decryptMfaSecret, matchTotpStep } from './adminMfa';
import {
  ADMIN_MFA_CLAIM,
  MAX_FAILS,
  LOCK_MS,
  toMillis,
  AdminMfaPatch,
} from './adminMfaPolicy';

export interface AdminMfaPrivateData {
  secret_enc?: string;
  pending_secret_enc?: string | null;
  pending_created_at?: any;
  backup_code_hashes?: string[];
  last_totp_step?: number;
  fail_count?: number;
  locked_until?: any;
}

export interface VerifyMfaResult {
  outcome: 'success' | 'failed' | 'locked' | 'not_enrolled';
  method: 'totp' | 'backup_code';
  isLockout?: boolean;
  failCount?: number;
  backupCodesLeft?: number;
  isReplay?: boolean;
}

export function getMfaPrivateDocRef(uid: string) {
  return adminDb.collection('Admins').doc(uid).collection('Private').doc('mfa');
}

export async function getAdminMfaPrivateDoc(uid: string): Promise<AdminMfaPrivateData | null> {
  const snap = await getMfaPrivateDocRef(uid).get();
  if (!snap.exists) return null;
  return snap.data() as AdminMfaPrivateData;
}

export function isMfaLocked(mfaData: AdminMfaPrivateData | null | undefined, nowMs: number = Date.now()): boolean {
  if (!mfaData?.locked_until) return false;
  const lockedUntilMs = toMillis(mfaData.locked_until);
  return typeof lockedUntilMs === 'number' && lockedUntilMs > nowMs;
}

/**
 * 1회의 runTransaction으로 잠금 확인, TOTP/백업코드 판정, 실패 시 fail_count+1, 성공 시 fail_count 0 및 last_totp_step 원자적 갱신
 * 모든 읽기(tx.get)는 첫 쓰기(tx.update)보다 먼저 수행
 */
export async function verifyAdminMfaAttempt(
  uid: string,
  rawCode: string,
  nowMs: number = Date.now()
): Promise<VerifyMfaResult> {
  return await adminDb.runTransaction(async (tx) => {
    const ref = getMfaPrivateDocRef(uid);
    const snap = await tx.get(ref);
    const isTotp = /^\d{6}$/.test(rawCode);
    const method: 'totp' | 'backup_code' = isTotp ? 'totp' : 'backup_code';

    if (!snap.exists) return { outcome: 'not_enrolled', method };

    const data = snap.data() as AdminMfaPrivateData;
    if (!data?.secret_enc) return { outcome: 'not_enrolled', method };

    if (isMfaLocked(data, nowMs)) {
      return { outcome: 'locked', method, failCount: data.fail_count || 0 };
    }

    if (isTotp) {
      const plainSecret = decryptMfaSecret(data.secret_enc);
      const step = matchTotpStep(plainSecret, rawCode, nowMs, 1);
      const isReplay =
        step !== null &&
        typeof data.last_totp_step === 'number' &&
        step <= data.last_totp_step;

      if (step !== null && !isReplay) {
        tx.update(ref, {
          fail_count: 0,
          locked_until: null,
          last_totp_step: step,
        });
        const backupCodesLeft = Array.isArray(data.backup_code_hashes) ? data.backup_code_hashes.length : 0;
        return { outcome: 'success', method: 'totp', backupCodesLeft };
      }

      const nextFail = (data.fail_count || 0) + 1;
      const isLockout = nextFail >= MAX_FAILS;
      const lockedUntil = isLockout ? new Date(nowMs + LOCK_MS) : null;
      tx.update(ref, {
        fail_count: nextFail,
        locked_until: lockedUntil,
      });
      return { outcome: 'failed', method: 'totp', isLockout, failCount: nextFail, isReplay };
    }

    const targetHash = hashBackupCode(rawCode);
    const hashes = Array.isArray(data.backup_code_hashes) ? [...data.backup_code_hashes] : [];
    const targetIndex = hashes.indexOf(targetHash);

    if (targetIndex !== -1) {
      hashes.splice(targetIndex, 1);
      tx.update(ref, {
        backup_code_hashes: hashes,
        fail_count: 0,
        locked_until: null,
      });
      return { outcome: 'success', method: 'backup_code', backupCodesLeft: hashes.length };
    }

    const nextFail = (data.fail_count || 0) + 1;
    const isLockout = nextFail >= MAX_FAILS;
    const lockedUntil = isLockout ? new Date(nowMs + LOCK_MS) : null;
    tx.update(ref, {
      fail_count: nextFail,
      locked_until: lockedUntil,
    });
    return { outcome: 'failed', method: 'backup_code', isLockout, failCount: nextFail };
  });
}

export async function recordMfaFailure(
  uid: string,
  currentFailCount: number = 0,
  nowMs: number = Date.now()
): Promise<{ failCount: number; lockedUntil: Date | null; isLockout: boolean }> {
  const nextFail = currentFailCount + 1;
  const isLockout = nextFail >= MAX_FAILS;
  const lockedUntil = isLockout ? new Date(nowMs + LOCK_MS) : null;
  await getMfaPrivateDocRef(uid).set({ fail_count: nextFail, locked_until: lockedUntil }, { merge: true });
  return { failCount: nextFail, lockedUntil, isLockout };
}

export async function recordMfaSuccess(uid: string, totpStep?: number): Promise<void> {
  const patch: Record<string, any> = { fail_count: 0, locked_until: null };
  if (totpStep !== undefined) patch.last_totp_step = totpStep;
  await getMfaPrivateDocRef(uid).set(patch, { merge: true });
}

export async function consumeBackupCode(
  uid: string,
  rawCode: string,
  nowMs: number = Date.now()
): Promise<boolean> {
  return await adminDb.runTransaction(async (tx) => {
    const ref = getMfaPrivateDocRef(uid);
    const snap = await tx.get(ref);
    if (!snap.exists) return false;

    const data = snap.data() as AdminMfaPrivateData;
    if (isMfaLocked(data, nowMs)) return false;

    const targetHash = hashBackupCode(rawCode);
    const hashes = Array.isArray(data?.backup_code_hashes) ? [...data.backup_code_hashes] : [];
    const targetIndex = hashes.indexOf(targetHash);

    // 해시 불일치 시 쓰기 없이 즉시 false 반환 (거부는 쓰기 0회)
    if (targetIndex === -1) return false;

    hashes.splice(targetIndex, 1);
    tx.update(ref, {
      backup_code_hashes: hashes,
      fail_count: 0,
      locked_until: null,
    });

    return true;
  });
}

/**
 * Firebase Auth Custom User Claims 설정
 * 기존 클레임을 펼쳐서 보존하며 admin_mfa_auth_time 만 주입
 */
export async function setAdminMfaClaim(uid: string, authTime: number): Promise<void> {
  const auth = getAuth(getAdminApp());
  const user = await auth.getUser(uid);
  const existingClaims = user.customClaims || {};
  await auth.setCustomUserClaims(uid, {
    ...existingClaims,
    [ADMIN_MFA_CLAIM]: authTime,
  });
}

export async function updateAdminGracePatch(uid: string, patch: AdminMfaPatch): Promise<void> {
  await adminDb.collection('Admins').doc(uid).update(patch);
}
