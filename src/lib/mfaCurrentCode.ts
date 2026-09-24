import { verifyTotpToken } from '@/lib/totp';
import { decryptMfaSecret } from '@/lib/mfaSecretCrypto';
import { hashBackupCode } from '@/lib/mfaBackupCodes';
import type { Firestore } from 'firebase-admin/firestore';

/**
 * 6자리 숫자면 저장된 암호화 secret을 decryptMfaSecret로 풀어 verifyTotpToken으로 확인.
 * 아니면 백업코드로 보고 트랜잭션 안에서 해시를 찾아 제거(1회용).
 * 맞으면 true, 틀리면 false. 등록 안 된 사용자면 false.
 */
export async function verifyCurrentMfaCode(
  adminDb: Firestore,
  uid: string,
  code: string
): Promise<boolean> {
  if (!uid || !code) {
    return false;
  }

  const cleanCode = code.trim();
  if (!cleanCode) {
    return false;
  }

  const userDoc = await adminDb.collection('Users').doc(uid).get();
  if (!userDoc.exists) {
    return false;
  }

  const userData = userDoc.data();
  if (!userData || !userData.mfa_enabled) {
    return false;
  }

  // 6자리 숫자면 TOTP 확인
  if (/^\d{6}$/.test(cleanCode)) {
    const encryptedSecret = userData.mfa_secret;
    if (!encryptedSecret || typeof encryptedSecret !== 'string') {
      return false;
    }
    try {
      const plainSecret = decryptMfaSecret(encryptedSecret);
      return verifyTotpToken(plainSecret, cleanCode);
    } catch {
      return false;
    }
  }

  // 아니면 백업코드로 보고 트랜잭션 안에서 해시를 찾아 제거(1회용)
  try {
    const result = await adminDb.runTransaction(async (transaction) => {
      const secRef = adminDb
        .collection('Users')
        .doc(uid)
        .collection('Private')
        .doc('security');
      const secDoc = await transaction.get(secRef);

      if (!secDoc.exists) {
        return false;
      }

      const backupCodeHashes: string[] = secDoc.data()?.mfa_backup_code_hashes || [];
      const targetHash = hashBackupCode(cleanCode);
      const index = backupCodeHashes.indexOf(targetHash);

      if (index === -1) {
        return false;
      }

      const updatedHashes = [...backupCodeHashes];
      updatedHashes.splice(index, 1);
      transaction.set(secRef, { mfa_backup_code_hashes: updatedHashes }, { merge: true });
      return true;
    });

    return Boolean(result);
  } catch {
    return false;
  }
}
