import crypto from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';

/**
 * PIN 단방향 SHA-256 해시 생성 (PIN_SALT 환경변수 사용)
 */
export function hashPin(pin: string): string {
  const salt = process.env.PIN_SALT || 'cobil_default_pin_salt';
  return crypto.createHash('sha256').update(pin + salt).digest('hex');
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

  const hashedAttempt = hashPin(plainPin);
  if (secData.pin_hash !== hashedAttempt) {
    return { ok: false, reason: 'INVALID_PIN' };
  }

  return { ok: true, uid };
}
