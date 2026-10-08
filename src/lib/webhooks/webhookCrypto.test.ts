import crypto from 'node:crypto';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  generateWebhookSecret,
  isWebhookKeyConfigured,
  encryptWebhookSecret,
  decryptWebhookSecret,
  signWebhook,
  buildWebhookHeaders,
} from './webhookCrypto';

describe('webhookCrypto', () => {
  const originalEnv = process.env.WEBHOOK_SECRET_KEY;
  const testMasterKeyHex = Buffer.alloc(32, 11).toString('hex'); // 64 hex chars

  beforeEach(() => {
    process.env.WEBHOOK_SECRET_KEY = testMasterKeyHex;
  });

  afterEach(() => {
    process.env.WEBHOOK_SECRET_KEY = originalEnv;
  });

  describe('Secret Generation & Config Check', () => {
    it('generates a secret starting with whsec_ and base64 payload', () => {
      const secret = generateWebhookSecret();
      expect(secret.startsWith('whsec_')).toBe(true);
      const b64Part = secret.slice('whsec_'.length);
      const decoded = Buffer.from(b64Part, 'base64');
      expect(decoded.length).toBe(24);
    });

    it('checks isWebhookKeyConfigured correctly', () => {
      expect(isWebhookKeyConfigured()).toBe(true);
      delete process.env.WEBHOOK_SECRET_KEY;
      expect(isWebhookKeyConfigured()).toBe(false);
      process.env.WEBHOOK_SECRET_KEY = 'short_key';
      expect(isWebhookKeyConfigured()).toBe(false);
    });
  });

  describe('Encryption & Decryption (AES-256-GCM)', () => {
    it('round-trips encryption and decryption accurately', () => {
      const plain = generateWebhookSecret();
      const encrypted = encryptWebhookSecret(plain);
      const decrypted = decryptWebhookSecret(encrypted);
      expect(decrypted).toBe(plain);
    });

    it('produces different ciphertext for the same plaintext due to random IV', () => {
      const plain = generateWebhookSecret();
      const enc1 = encryptWebhookSecret(plain);
      const enc2 = encryptWebhookSecret(plain);
      expect(enc1).not.toBe(enc2);
    });

    it('throws when auth tag is tampered by 1 byte', () => {
      const plain = generateWebhookSecret();
      const encrypted = encryptWebhookSecret(plain);
      const parts = encrypted.split(':');
      expect(parts.length).toBe(3);

      const tagBuf = Buffer.from(parts[1], 'hex');
      tagBuf[0] ^= 0x01; // flip 1 bit
      const tamperedTag = tagBuf.toString('hex');
      const tamperedEnc = `${parts[0]}:${tamperedTag}:${parts[2]}`;

      expect(() => decryptWebhookSecret(tamperedEnc)).toThrow();
    });

    it('throws code WEBHOOK_KEY_MISSING on missing, 63-char, or non-hex key', () => {
      const plain = 'test_secret';

      delete process.env.WEBHOOK_SECRET_KEY;
      expect(() => encryptWebhookSecret(plain)).toThrowError(
        expect.objectContaining({ code: 'WEBHOOK_KEY_MISSING' })
      );

      process.env.WEBHOOK_SECRET_KEY = 'a'.repeat(63);
      expect(() => encryptWebhookSecret(plain)).toThrowError(
        expect.objectContaining({ code: 'WEBHOOK_KEY_MISSING' })
      );

      process.env.WEBHOOK_SECRET_KEY = 'z'.repeat(64);
      expect(() => encryptWebhookSecret(plain)).toThrowError(
        expect.objectContaining({ code: 'WEBHOOK_KEY_MISSING' })
      );
    });
  });

  describe('Standard Webhooks Signing', () => {
    it('verifies signing vector and asserts that raw secret string produces different signature', () => {
      const rawKeyBytes = Buffer.alloc(24, 7);
      const secret = `whsec_${rawKeyBytes.toString('base64')}`;
      const msgId = 'evt_test';
      const ts = 1700000000;
      const body = '{"a":1}';

      // Expected calculation using decoded raw key buffer
      const expectedSig = crypto
        .createHmac('sha256', rawKeyBytes)
        .update(`${msgId}.${ts}.${body}`)
        .digest('base64');

      // Erroneous calculation if secret string were used as key directly
      const wrongSigUsingString = crypto
        .createHmac('sha256', Buffer.from(secret, 'utf8'))
        .update(`${msgId}.${ts}.${body}`)
        .digest('base64');

      const actualSig = signWebhook(secret, msgId, ts, body);
      expect(actualSig).toBe(expectedSig);
      expect(actualSig).not.toBe(wrongSigUsingString);

      const headers = buildWebhookHeaders({
        secret,
        msgId,
        body,
        nowMs: ts * 1000,
      });

      expect(headers['webhook-id']).toBe(msgId);
      expect(headers['webhook-timestamp']).toBe(String(ts));
      expect(headers['webhook-signature']).toBe(`v1,${expectedSig}`);
      expect(headers['content-type']).toBe('application/json');
      expect(headers['user-agent']).toBe('COBIL-ONE-Webhooks/1');
    });
  });
});
