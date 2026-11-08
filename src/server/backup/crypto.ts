import crypto from 'node:crypto';

export const BACKUP_MAGIC = Buffer.from([0x43, 0x42, 0x4b, 0x50]); // 'CBKP'
export const BACKUP_VERSION = 1;
export const IV_LENGTH = 12;
export const TAG_LENGTH = 16;
export const HEADER_LENGTH = BACKUP_MAGIC.length + 1 + IV_LENGTH + TAG_LENGTH; // 33 bytes

export function getEncryptionKey(overrideKey?: string): Buffer {
  const secret = overrideKey || process.env.BACKUP_ENCRYPTION_KEY;
  if (!secret?.trim()) {
    throw new Error('BACKUP_ENCRYPTION_KEY environment variable is required');
  }
  const keyBuffer = Buffer.from(secret.trim(), 'base64');
  if (keyBuffer.length !== 32) {
    throw new Error('BACKUP_ENCRYPTION_KEY must be a valid 32-byte base64 string');
  }
  return keyBuffer;
}

export function encryptBackupBuffer(plain: Uint8Array, key: Buffer): Uint8Array {
  if (key.length !== 32) {
    throw new Error('Encryption key must be 32 bytes for AES-256-GCM');
  }
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(Buffer.from(plain)), cipher.final()]);
  const tag = cipher.getAuthTag();

  const header = Buffer.concat([
    BACKUP_MAGIC,
    Buffer.from([BACKUP_VERSION]),
    iv,
    tag,
  ]);
  return Buffer.concat([header, encrypted]);
}

export function decryptBackupBuffer(cipherData: Uint8Array, key: Buffer): Uint8Array {
  if (key.length !== 32) {
    throw new Error('Encryption key must be 32 bytes for AES-256-GCM');
  }
  const buf = Buffer.from(cipherData);
  if (buf.length < HEADER_LENGTH) {
    throw new Error('Encrypted backup data is truncated or invalid');
  }

  const magic = buf.subarray(0, BACKUP_MAGIC.length);
  if (!magic.equals(BACKUP_MAGIC)) {
    throw new Error('Invalid backup header magic bytes');
  }
  const version = buf[BACKUP_MAGIC.length];
  if (version !== BACKUP_VERSION && version !== 2) {
    throw new Error(`Unsupported backup format version: ${version}`);
  }

  const ivOffset = BACKUP_MAGIC.length + 1;
  const tagOffset = ivOffset + IV_LENGTH;
  const iv = buf.subarray(ivOffset, tagOffset);
  const tag = version === 2 ? buf.subarray(-TAG_LENGTH) : buf.subarray(tagOffset, tagOffset + TAG_LENGTH);
  const ciphertext = version === 2 ? buf.subarray(tagOffset, -TAG_LENGTH) : buf.subarray(HEADER_LENGTH);

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function computeSha256(data: Uint8Array): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}
