import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { HttpError } from '../../http/errors';

export function assertBillingKeyEncryptionConfigured(): Buffer {
  const raw = process.env.BILLING_KEY_ENCRYPTION_KEY;
  if (!raw || !/^[a-fA-F0-9]{64}$/.test(raw)) {
    throw new HttpError(503, 'BILLING_KEY_ENCRYPTION_NOT_CONFIGURED', '빌링키 암호화 키 설정이 없습니다');
  }
  return Buffer.from(raw, 'hex');
}

export function encryptBillingKey(companyId: string, plain: string): Buffer {
  const key = assertBillingKeyEncryptionConfigured();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`billing-key:v1:${companyId}`));
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from([1]), iv, tag, encrypted]);
}

export function decryptBillingKey(companyId: string, enc: Buffer): string {
  const key = assertBillingKeyEncryptionConfigured();
  if (!enc || enc.length < 1 + 12 + 16 || enc[0] !== 1) {
    throw new HttpError(500, 'BILLING_KEY_DECRYPT_FAILED', '빌링키 복호화에 실패했습니다');
  }
  const iv = enc.subarray(1, 13);
  const tag = enc.subarray(13, 29);
  const ciphertext = enc.subarray(29);
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(`billing-key:v1:${companyId}`));
    decipher.setAuthTag(tag);
    return decipher.update(ciphertext).toString('utf8') + decipher.final('utf8');
  } catch {
    throw new HttpError(500, 'BILLING_KEY_DECRYPT_FAILED', '빌링키 복호화에 실패했습니다');
  }
}
