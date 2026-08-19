import crypto from 'crypto';

function getMasterSecret(): string {
  const secret = process.env.MFA_ENCRYPTION_SECRET;
  if (!secret) {
    throw new Error('MFA_ENCRYPTION_SECRET is not configured');
  }
  return secret;
}

export function encryptMfaSecret(plainSecret: string): string {
  const iv = crypto.randomBytes(16);
  const key = crypto.scryptSync(getMasterSecret(), 'mfa-salt', 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainSecret, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptMfaSecret(encrypted: string): string {
  const parts = encrypted.split(':');
  if (parts.length !== 3) {
    // If plaintext fallback is needed (e.g. unencrypted string during transition)
    return encrypted;
  }
  const [ivHex, authTagHex, cipherHex] = parts;
  const key = crypto.scryptSync(getMasterSecret(), 'mfa-salt', 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(cipherHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
}
