/**
 * EDI Secret Encryption & Decryption Engine
 * Pure function: AES-256-GCM envelope format (v1:iv:tag:ciphertext)
 * Key is 32 bytes base64 passed as argument.
 * NO fallback to plaintext on failure.
 */

import crypto from 'crypto';

export interface EdiSecretEnvelopeObject {
  enc: string;
  kv?: number;
}

export type EdiSecretEnvelopeInput = string | EdiSecretEnvelopeObject;

function parseSecretKey(keyB64: string): Buffer {
  if (!keyB64 || typeof keyB64 !== 'string') {
    throw new Error('Secret key must be a non-empty base64 string');
  }
  const key = Buffer.from(keyB64, 'base64');
  if (key.length !== 32) {
    throw new Error(`Invalid secret key length: expected 32 bytes, got ${key.length} bytes`);
  }
  return key;
}

/**
 * Encrypt plaintext using AES-256-GCM with a 12-byte random IV.
 * Produces envelope string: v1:<ivHex>:<tagHex>:<cipherHex>
 */
export function encryptEdiSecret(keyB64: string, plaintext: string): string {
  const key = parseSecretKey(keyB64);
  if (typeof plaintext !== 'string') {
    throw new Error('Plaintext must be a string');
  }

  // NIST recommended 96-bit (12-byte) IV for AES-GCM
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypt envelope string or envelope object using AES-256-GCM.
 * Strictly throws on any error (format, wrong key, tampering).
 * Never returns plaintext as fallback.
 */
export function decryptEdiSecret(
  keyB64: string,
  envelope: EdiSecretEnvelopeInput
): string {
  const key = parseSecretKey(keyB64);

  const raw = typeof envelope === 'string' ? envelope : envelope?.enc;
  if (!raw || typeof raw !== 'string') {
    throw new Error('Invalid envelope: must be a non-empty string or envelope object');
  }

  const parts = raw.split(':');
  if (parts.length !== 4) {
    throw new Error('Invalid envelope format: expected version:iv:tag:ciphertext');
  }

  const [version, ivHex, tagHex, cipherHex] = parts;
  if (version !== 'v1') {
    throw new Error(`Unsupported envelope version: '${version}'`);
  }

  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  const ciphertext = Buffer.from(cipherHex, 'hex');

  if (iv.length !== 12) {
    throw new Error(`Invalid IV length: expected 12 bytes, got ${iv.length} bytes`);
  }
  if (tag.length !== 16) {
    throw new Error(`Invalid tag length: expected 16 bytes, got ${tag.length} bytes`);
  }

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);

  try {
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    throw new Error('Decryption failed: tampered ciphertext or incorrect secret key');
  }
}
