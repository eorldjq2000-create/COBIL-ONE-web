import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import { decryptEdiSecret, encryptEdiSecret } from './ediSecret';

describe('ediSecret - AES-256-GCM envelope encryption', () => {
  const validKeyA = crypto.randomBytes(32).toString('base64');
  const validKeyB = crypto.randomBytes(32).toString('base64');

  it('performs complete roundtrip encryption and decryption for passwords and SSH keys', () => {
    const samples = [
      'SimplePassword123!',
      '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA...\n-----END OPENSSH PRIVATE KEY-----',
      '한글 및 다국어 특수문자 비밀값 🔒 1234567890 !@#$%^&*()',
      '',
    ];

    for (const sample of samples) {
      const envelope = encryptEdiSecret(validKeyA, sample);
      expect(envelope.startsWith('v1:')).toBe(true);

      const decrypted = decryptEdiSecret(validKeyA, envelope);
      expect(decrypted).toBe(sample);
    }
  });

  it('generates distinct IVs and ciphertexts for the same plaintext', () => {
    const plaintext = 'SameSecretValue';
    const env1 = encryptEdiSecret(validKeyA, plaintext);
    const env2 = encryptEdiSecret(validKeyA, plaintext);

    expect(env1).not.toBe(env2);
    expect(decryptEdiSecret(validKeyA, env1)).toBe(plaintext);
    expect(decryptEdiSecret(validKeyA, env2)).toBe(plaintext);
  });

  it('supports envelope object input with enc field', () => {
    const plaintext = 'SecretForObjectEnvelope';
    const envelopeStr = encryptEdiSecret(validKeyA, plaintext);
    const envelopeObj = { enc: envelopeStr, kv: 1 };

    expect(decryptEdiSecret(validKeyA, envelopeObj)).toBe(plaintext);
  });

  describe('tampering rejection (auth tag, ciphertext, iv, version)', () => {
    it('rejects tampered ciphertext', () => {
      const envelope = encryptEdiSecret(validKeyA, 'ConfidentialData');
      const parts = envelope.split(':');
      // Flip the last character of ciphertext hex
      const lastChar = parts[3].slice(-1);
      const replacement = lastChar === 'a' ? 'b' : 'a';
      parts[3] = parts[3].slice(0, -1) + replacement;
      const tampered = parts.join(':');

      expect(() => decryptEdiSecret(validKeyA, tampered)).toThrowError(
        /Decryption failed/
      );
    });

    it('rejects tampered auth tag', () => {
      const envelope = encryptEdiSecret(validKeyA, 'ConfidentialData');
      const parts = envelope.split(':');
      parts[2] = '0'.repeat(32); // All zero tag
      const tampered = parts.join(':');

      expect(() => decryptEdiSecret(validKeyA, tampered)).toThrowError(
        /Decryption failed/
      );
    });

    it('rejects tampered IV', () => {
      const envelope = encryptEdiSecret(validKeyA, 'ConfidentialData');
      const parts = envelope.split(':');
      parts[1] = 'f'.repeat(24); // Tampered IV
      const tampered = parts.join(':');

      expect(() => decryptEdiSecret(validKeyA, tampered)).toThrowError(
        /Decryption failed/
      );
    });

    it('rejects unsupported envelope version', () => {
      const envelope = encryptEdiSecret(validKeyA, 'ConfidentialData');
      const tampered = 'v2' + envelope.slice(2);
      expect(() => decryptEdiSecret(validKeyA, tampered)).toThrowError(
        /Unsupported envelope version/
      );
    });

    it('rejects malformed envelope format without plaintext fallback', () => {
      const malformed = 'NotAnEnvelopePlaintext';
      expect(() => decryptEdiSecret(validKeyA, malformed)).toThrowError(
        /Invalid envelope format/
      );
    });
  });

  describe('key validation & key mismatch', () => {
    it('rejects decryption when using a different key', () => {
      const envelope = encryptEdiSecret(validKeyA, 'ConfidentialData');
      expect(() => decryptEdiSecret(validKeyB, envelope)).toThrowError(
        /Decryption failed/
      );
    });

    it('rejects invalid key lengths (not 32 bytes)', () => {
      const shortKey = crypto.randomBytes(16).toString('base64');
      const longKey = crypto.randomBytes(48).toString('base64');

      expect(() => encryptEdiSecret(shortKey, 'test')).toThrowError(
        /Invalid secret key length/
      );
      expect(() => decryptEdiSecret(shortKey, 'v1:a:b:c')).toThrowError(
        /Invalid secret key length/
      );
      expect(() => encryptEdiSecret(longKey, 'test')).toThrowError(
        /Invalid secret key length/
      );
      expect(() => decryptEdiSecret(longKey, 'v1:a:b:c')).toThrowError(
        /Invalid secret key length/
      );
    });

    it('rejects empty or missing key', () => {
      expect(() => encryptEdiSecret('', 'test')).toThrowError(
        /Secret key must be a non-empty/
      );
    });
  });
});
