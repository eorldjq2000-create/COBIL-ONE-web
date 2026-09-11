import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';

/**
 * 사용자별 salt가 주어진 경우 scryptKey 반환, 없는 경우 레거시 PIN 확인 전용 폴백
 */
export function hashPin(pin: string, userSalt?: string): string {
  // 레거시 PIN 확인 전용 폴백: userSalt가 없을 때 전역 salt 사용 (기존 사용자 PIN 변경 마이그레이션 지원)
  const salt = userSalt || process.env.PIN_SALT || 'cobil_default_pin_salt';
  const key = crypto.scryptSync(pin, salt, 32);
  return key.toString('hex');
}

/**
 * PIN 설정 시 사용자별로 생성해 pin_salt 에 저장한다
 */
export function generatePinSalt(): string {
  return crypto.randomBytes(16).toString('hex');
}

export interface VerifyPinResult {
  ok: boolean;
  reason?: 'NOT_FOUND' | 'NO_PIN_SET' | 'INVALID_PIN' | 'NOT_APPROVED';
  uid?: string;
}

/**
 * 회사 코드 및 사번(employee_id) 기반으로 직원 조회 후 PIN 검증
 */
export async function resolveAndVerifyPin(
  company_code: string,
  employee_id: string,
  plainPin: string,
  adminDb: Firestore
): Promise<VerifyPinResult> {
  if (!company_code || !employee_id || !plainPin) {
    return { ok: false, reason: 'NOT_FOUND' };
  }

  const snap = await adminDb.collection('Users')
    .where('company_code', '==', company_code)
    .where('employee_id', '==', employee_id.trim())
    .limit(1)
    .get();

  if (snap.empty) {
    return { ok: false, reason: 'NOT_FOUND' };
  }

  const userDoc = snap.docs[0];
  const userData = userDoc.data();
  if (userData?.is_approved !== true) {
    return { ok: false, reason: 'NOT_APPROVED' };
  }
  const uid = userDoc.id;

  const secSnap = await adminDb.collection('Users').doc(uid).collection('Private').doc('security').get();
  if (!secSnap.exists) {
    return { ok: false, reason: 'NO_PIN_SET' };
  }

  const secData = secSnap.data();
  if (!secData?.pin_hash) {
    return { ok: false, reason: 'NO_PIN_SET' };
  }

  // 사용자 개별 salt가 있는 경우 scrypt 해시 검증
  const userSalt = secData.pin_salt;
  if (!userSalt) {
    // salt 필드가 없는 기존 PIN 사용자 -> 강제 재설정 권유 (또는 INVALID_PIN)
    return { ok: false, reason: 'NO_PIN_SET' };
  }

  const hashedAttempt = hashPin(plainPin, userSalt);
  if (secData.pin_hash !== hashedAttempt) {
    return { ok: false, reason: 'INVALID_PIN' };
  }

  return { ok: true, uid };
}
