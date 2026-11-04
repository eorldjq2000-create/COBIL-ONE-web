import crypto from 'crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BACKUP_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

export function base32Decode(base32Str: string): Buffer {
  const cleaned = base32Str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;

    value = (value << 5) | idx;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function generateOtpAuthUri(accountName: string, issuer: string, secret: string): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}`;
  const encIssuer = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encIssuer}&algorithm=SHA1&digits=6&period=30`;
}

export function generateTotpToken(secretBase32: string, counter: number): string {
  const key = base32Decode(secretBase32);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigInt64BE(BigInt(counter), 0);

  const hmac = crypto.createHmac('sha1', key).update(counterBuffer).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;

  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 1000000;
  return otp.toString().padStart(6, '0');
}

export function matchTotpStep(
  secretBase32: string,
  code: string,
  nowMs: number = Date.now(),
  window: number = 1,
  stepSec: number = 30
): number | null {
  if (typeof code !== 'string') return null;
  const cleanCode = code.trim();
  if (!/^\d{6}$/.test(cleanCode)) return null;

  const currentStep = Math.floor(nowMs / 1000 / stepSec);
  for (let offset = -window; offset <= window; offset++) {
    const step = currentStep + offset;
    if (generateTotpToken(secretBase32, step) === cleanCode) {
      return step;
    }
  }

  return null;
}

export function isAdminMfaConfigured(): boolean {
  const secret = process.env.ADMIN_MFA_ENCRYPTION_SECRET;
  return typeof secret === 'string' && secret.length >= 32;
}

function deriveMasterKey(): Buffer {
  if (!isAdminMfaConfigured()) {
    throw new Error('ADMIN_MFA_NOT_CONFIGURED');
  }
  return crypto.scryptSync(process.env.ADMIN_MFA_ENCRYPTION_SECRET!, 'cobil-admin-mfa-v1', 32);
}

export function encryptMfaSecret(plainSecret: string): string {
  const key = deriveMasterKey();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainSecret, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptMfaSecret(encrypted: string): string {
  const key = deriveMasterKey();
  if (typeof encrypted !== 'string') {
    throw new Error('ADMIN_MFA_DECRYPT_FAILED');
  }
  const parts = encrypted.split(':');
  if (parts.length !== 3) {
    throw new Error('ADMIN_MFA_DECRYPT_FAILED');
  }
  const [ivHex, authTagHex, cipherHex] = parts;
  if (!ivHex || !authTagHex || !cipherHex) {
    throw new Error('ADMIN_MFA_DECRYPT_FAILED');
  }

  const authTag = Buffer.from(authTagHex, 'hex');
  if (authTag.length !== 16) {
    throw new Error('ADMIN_MFA_DECRYPT_FAILED');
  }

  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'), { authTagLength: 16 });
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(Buffer.from(cipherHex, 'hex')), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    throw new Error('ADMIN_MFA_DECRYPT_FAILED');
  }
}

export function generateBackupCode(): string {
  let code = '';
  for (let i = 0; i < 10; i++) {
    code += BACKUP_CODE_ALPHABET[crypto.randomInt(BACKUP_CODE_ALPHABET.length)];
  }
  return code;
}

export function generateBackupCodes(count: number = 10): string[] {
  return Array.from({ length: count }, () => generateBackupCode());
}

export function hashBackupCode(code: string): string {
  return crypto.createHash('sha256').update(code.toUpperCase().trim()).digest('hex');
}
