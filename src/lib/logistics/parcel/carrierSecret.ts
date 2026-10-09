import crypto from 'crypto';

const HEX_REGEX = /^[0-9a-fA-F]+$/;

/**
 * Carrier Key AES-256-GCM strict 복호화
 * - iv:tag:cipher 정확히 3분할 (각각 유효한 hex 형식)
 * - scrypt(masterSecret, 'salt', 32) 키 유도
 * - AES-256-GCM authTag 검증 실패 시 즉시 throw
 * - 평문 통과 없음 (오류 시 예외 발생)
 */
export function decryptCarrierKeyStrict(enc: string, masterSecret: string): string {
  if (!enc || typeof enc !== 'string') {
    throw new Error('INVALID_SECRET: encrypted string is required');
  }
  if (!masterSecret || typeof masterSecret !== 'string') {
    throw new Error('INVALID_MASTER_SECRET: masterSecret is required');
  }

  const parts = enc.split(':');
  if (parts.length !== 3) {
    throw new Error('INVALID_SECRET_FORMAT: cipher must have exactly 3 parts (iv:tag:cipher)');
  }

  const [ivHex, authTagHex, cipherHex] = parts;
  if (!ivHex || ivHex.length !== 32 || !HEX_REGEX.test(ivHex)) {
    throw new Error('INVALID_IV: iv must be 32 hex characters (16 bytes)');
  }
  if (!authTagHex || authTagHex.length !== 32 || !HEX_REGEX.test(authTagHex)) {
    throw new Error('INVALID_AUTH_TAG: authTag must be 32 hex characters (16 bytes)');
  }
  if (!cipherHex || cipherHex.length % 2 !== 0 || !HEX_REGEX.test(cipherHex)) {
    throw new Error('INVALID_CIPHERTEXT: ciphertext must be valid hex');
  }

  const key = crypto.scryptSync(masterSecret, 'salt', 32);
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  let decrypted = decipher.update(cipherHex, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  return decrypted;
}
