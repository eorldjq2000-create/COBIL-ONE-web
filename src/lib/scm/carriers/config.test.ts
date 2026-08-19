import { describe, expect, it, beforeEach } from 'vitest';
import { encryptCarrierKey, decryptCarrierKey } from './config';
import crypto from 'crypto';

describe('scm/carriers/config', () => {
  beforeEach(() => {
    process.env.CARRIER_ENCRYPTION_SECRET = 'carrier-secret-key-32-chars-long!';
  });

  it('encrypts and decrypts carrier key with AES-256-GCM', () => {
    const rawKey = 'dhl-api-key-98765';
    const encrypted = encryptCarrierKey(rawKey);

    expect(encrypted.split(':').length).toBe(3);
    expect(decryptCarrierKey(encrypted)).toBe(rawKey);
  });

  it('decrypts legacy CBC encrypted carrier key correctly', () => {
    const masterSecret = 'carrier-secret-key-32-chars-long!';
    const iv = crypto.randomBytes(16);
    const key = crypto.scryptSync(masterSecret, 'salt', 32);
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
    let encrypted = cipher.update('legacy-carrier-key', 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const legacyEncrypted = `${iv.toString('hex')}:${encrypted}`;

    expect(legacyEncrypted.split(':').length).toBe(2);
    expect(decryptCarrierKey(legacyEncrypted)).toBe('legacy-carrier-key');
  });
});
