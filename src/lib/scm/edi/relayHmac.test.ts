import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  computeBodyHash,
  computeCanonicalString,
  signRelayRequest,
  verifyRelayRequest,
} from './relayHmac';

describe('relayHmac - signing, verification & test vectors', () => {
  const secret = 'cobil-edi-relay-secret-key-32b!!';
  const vectorsPath = path.join(__dirname, 'relayHmac.vectors.json');
  const vectorsData = JSON.parse(fs.readFileSync(vectorsPath, 'utf8'));

  it('passes all 5 common test vectors loaded from relayHmac.vectors.json', () => {
    for (const v of vectorsData.vectors) {
      const seenSet = new Set<string>(v.seenNonces);
      const result = verifyRelayRequest(v.secret, v.headers, v.body, v.nowMs, seenSet);

      expect(result.ok).toBe(v.expectedOk);
      expect(result.code).toBe(v.expectedCode);
      if (v.expectedOk) {
        expect(result.statusCode).toBe(200);
      } else {
        expect(result.statusCode).toBe(401);
      }
    }
  });

  it('signRelayRequest produces canonical string and exact vector 1 signature', () => {
    const v1 = vectorsData.vectors[0];
    const signResult = signRelayRequest(v1.secret, {
      timestamp: v1.timestamp,
      nonce: v1.nonce,
      body: v1.body,
    });

    const expectedCanonical = `${v1.timestamp}.${v1.nonce}.${computeBodyHash(v1.body)}`;
    expect(signResult.canonical).toBe(expectedCanonical);
    expect(signResult.signature).toBe(v1.headers['x-relay-signature']);
    expect(signResult.headers['x-relay-timestamp']).toBe(String(v1.timestamp));
    expect(signResult.headers['x-relay-nonce']).toBe(v1.nonce);
    expect(signResult.headers['x-relay-signature']).toBe(v1.headers['x-relay-signature']);
  });

  describe('clock boundaries (±5 minutes exact, 5min + 1s, future)', () => {
    const baseNow = 1773000000000;
    const nonce = 'boundary-nonce-12';
    const body = '{"check":"clock"}';

    it('accepts exact 5 minutes boundary (300,000 ms)', () => {
      // 5 min ago
      const tsPast = baseNow - 300_000;
      const signedPast = signRelayRequest(secret, { timestamp: tsPast, nonce, body });
      const resPast = verifyRelayRequest(secret, signedPast.headers, body, baseNow);
      expect(resPast.ok).toBe(true);

      // 5 min ahead
      const tsFuture = baseNow + 300_000;
      const signedFuture = signRelayRequest(secret, { timestamp: tsFuture, nonce, body });
      const resFuture = verifyRelayRequest(secret, signedFuture.headers, body, baseNow);
      expect(resFuture.ok).toBe(true);
    });

    it('rejects at 5 minutes + 1 ms and 5 minutes + 1 second', () => {
      // 5 min + 1 ms ago
      const tsPast1 = baseNow - 300_001;
      const signed1 = signRelayRequest(secret, { timestamp: tsPast1, nonce, body });
      const res1 = verifyRelayRequest(secret, signed1.headers, body, baseNow);
      expect(res1.ok).toBe(false);
      expect(res1.code).toBe('TIMESTAMP_OUT_OF_RANGE');

      // 5 min + 1 second ago
      const tsPastSec = baseNow - 301_000;
      const signedSec = signRelayRequest(secret, { timestamp: tsPastSec, nonce, body });
      const resSec = verifyRelayRequest(secret, signedSec.headers, body, baseNow);
      expect(resSec.ok).toBe(false);
      expect(resSec.code).toBe('TIMESTAMP_OUT_OF_RANGE');

      // 5 min + 1 ms in future
      const tsFut1 = baseNow + 300_001;
      const signedFut1 = signRelayRequest(secret, { timestamp: tsFut1, nonce, body });
      const resFut1 = verifyRelayRequest(secret, signedFut1.headers, body, baseNow);
      expect(resFut1.ok).toBe(false);
      expect(resFut1.code).toBe('TIMESTAMP_OUT_OF_RANGE');
    });
  });

  describe('nonce callback and tampering', () => {
    it('rejects reused nonce with callback function', () => {
      const now = 1773000000000;
      const signed = signRelayRequest(secret, { timestamp: now, nonce: 'nonce-abc', body: 'ok' });

      const used = new Set<string>(['nonce-abc']);
      const callback = (n: string) => used.has(n);

      const res = verifyRelayRequest(secret, signed.headers, 'ok', now, callback);
      expect(res.ok).toBe(false);
      expect(res.code).toBe('NONCE_REUSED');
    });

    it('rejects when nonce in header is modified (tampered nonce)', () => {
      const now = 1773000000000;
      const signed = signRelayRequest(secret, { timestamp: now, nonce: 'nonce-orig', body: 'ok' });

      const tamperedHeaders = {
        ...signed.headers,
        'x-relay-nonce': 'nonce-modified',
      };

      const res = verifyRelayRequest(secret, tamperedHeaders, 'ok', now);
      expect(res.ok).toBe(false);
      expect(res.code).toBe('INVALID_SIGNATURE');
    });
  });

  describe('header normalization and malformed inputs', () => {
    it('supports uppercase header names', () => {
      const now = 1773000000000;
      const signed = signRelayRequest(secret, { timestamp: now, nonce: 'nonce-upper', body: 'data' });

      const upperHeaders = {
        'X-Relay-Timestamp': signed.headers['x-relay-timestamp'],
        'X-Relay-Nonce': signed.headers['x-relay-nonce'],
        'X-Relay-Signature': signed.headers['x-relay-signature'],
      };

      const res = verifyRelayRequest(secret, upperHeaders, 'data', now);
      expect(res.ok).toBe(true);
      expect(res.code).toBe('OK');
    });

    it('rejects missing headers with MISSING_HEADERS', () => {
      const res = verifyRelayRequest(secret, {}, 'data', 1773000000000);
      expect(res.ok).toBe(false);
      expect(res.code).toBe('MISSING_HEADERS');
    });

    it('rejects signature length mismatch without throwing', () => {
      const now = 1773000000000;
      const headers = {
        'x-relay-timestamp': String(now),
        'x-relay-nonce': 'nonce-len',
        'x-relay-signature': 'short',
      };
      const res = verifyRelayRequest(secret, headers, 'data', now);
      expect(res.ok).toBe(false);
      expect(res.code).toBe('INVALID_SIGNATURE');
    });
  });
});
