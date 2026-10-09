import { describe, it, expect } from 'vitest';
import {
  validatePortalPassword,
  assertValidPortalPassword,
  hashPortalPassword,
  verifyPortalPassword,
  fakeVerifyPortalPassword,
  StoredPortalCredential,
} from './password';
import { PortalError } from './portalEmail';

describe('password (§2-6, F13, §9-B 21, 22)', () => {
  describe('validatePortalPassword (F13, §9-B 21)', () => {
    it('enforces 10 to 128 code point boundaries after NFKC', () => {
      const pw9 = 'a1B@c2D#e'; // 9 chars
      const pw10 = 'a1B@c2D#e4'; // 10 chars
      const pw128 = 'a'.repeat(127) + '1'; // 128 chars
      const pw129 = 'a'.repeat(128) + '1'; // 129 chars

      expect(validatePortalPassword(pw9).valid).toBe(false);
      expect(validatePortalPassword(pw9).reason).toBe('LENGTH_INVALID');
      expect(validatePortalPassword(pw10).valid).toBe(true);
      expect(validatePortalPassword(pw128).valid).toBe(true);
      expect(validatePortalPassword(pw129).valid).toBe(false);
      expect(validatePortalPassword(pw129).reason).toBe('LENGTH_INVALID');
    });

    it('rejects passwords identical to email or local part of email (§9-B 21)', () => {
      const email = 'Staff@Cobil.co.kr';
      expect(validatePortalPassword('staff@cobil.co.kr', email).valid).toBe(false);
      expect(validatePortalPassword('STAFF', email).valid).toBe(false);
      expect(validatePortalPassword('Staff', email).reason).toBe('EMAIL_MATCH_DISALLOWED');
      expect(validatePortalPassword('differentSecret123', email).valid).toBe(true);
    });

    it('rejects passwords consisting of a single repeated character (§9-B 21)', () => {
      expect(validatePortalPassword('aaaaaaaaaa').valid).toBe(false);
      expect(validatePortalPassword('aaaaaaaaaa').reason).toBe('REPEATED_CHARS_DISALLOWED');
      expect(validatePortalPassword('1111111111').valid).toBe(false);
      expect(validatePortalPassword('a1aaaaaaaa').valid).toBe(true);
    });

    it('rejects control characters (U+0000~U+001F, U+007F)', () => {
      expect(validatePortalPassword('ValidPass12\u0000').valid).toBe(false);
      expect(validatePortalPassword('ValidPass12\u001f').valid).toBe(false);
      expect(validatePortalPassword('ValidPass12\u007f').valid).toBe(false);
      expect(validatePortalPassword('ValidPass12\u007f').reason).toBe('CONTROL_CHAR_DISALLOWED');
    });

    it('assertValidPortalPassword throws on invalid input', () => {
      expect(() => assertValidPortalPassword('short')).toThrow(PortalError);
      expect(() => assertValidPortalPassword('ValidPassword123!')).not.toThrow();
    });
  });

  describe('scrypt hashing and verification (§2-6, §9-B 21, 22)', () => {
    it('handles NFC and NFD Unicode normalization equivalently (§9-B 21)', async () => {
      const nfc = '가나다라마바사아자차123!'.normalize('NFC');
      const nfd = '가나다라마바사아자차123!'.normalize('NFD');

      const credential = await hashPortalPassword(nfc);
      expect(credential.v).toBe(1);
      expect(credential.algo).toBe('scrypt');
      expect(credential.N).toBe(32768);
      expect(credential.r).toBe(8);
      expect(credential.p).toBe(3);

      const verification = await verifyPortalPassword(nfd, credential);
      expect(verification.ok).toBe(true);
      expect(verification.needsRehash).toBe(false);
    });

    it('rejects passwords longer than 128 characters without calling scrypt (§9-B 21)', async () => {
      const dummyStored: StoredPortalCredential = {
        v: 1,
        algo: 'scrypt',
        N: 32768,
        r: 8,
        p: 3,
        keylen: 32,
        salt: Buffer.alloc(16).toString('base64'),
        hash: Buffer.alloc(32).toString('base64'),
      };

      const longPw = 'x'.repeat(129);
      await expect(verifyPortalPassword(longPw, dummyStored)).rejects.toThrow(PortalError);
    });

    it('detects lower-bound stored credential and flags needsRehash=true (§2-6, §9-B 22)', async () => {
      // Create weak stored credential (N=16384, r=8, p=1)
      const crypto = await import('crypto');
      const saltBuf = crypto.randomBytes(16);
      const weakKey = await new Promise<Buffer>((resolve, reject) => {
        crypto.scrypt('WeakPassword123!', saltBuf, 32, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (err, derived) => {
          if (err) reject(err);
          else resolve(derived);
        });
      });

      const weakStored: StoredPortalCredential = {
        v: 1,
        algo: 'scrypt',
        N: 16384,
        r: 8,
        p: 1,
        keylen: 32,
        salt: saltBuf.toString('base64'),
        hash: weakKey.toString('base64'),
      };

      const result = await verifyPortalPassword('WeakPassword123!', weakStored);
      expect(result.ok).toBe(true);
      expect(result.needsRehash).toBe(true);
    });

    it('rejects upper-bound exceeding or malformed credentials with 500 CRED_INVALID (§2-6, §9-B 22)', async () => {
      const excessiveN: StoredPortalCredential = {
        v: 1,
        algo: 'scrypt',
        N: 1048576, // 2^20 > 2^17
        r: 8,
        p: 3,
        keylen: 32,
        salt: Buffer.alloc(16).toString('base64'),
        hash: Buffer.alloc(32).toString('base64'),
      };

      await expect(verifyPortalPassword('Password1234!', excessiveN)).rejects.toThrow(PortalError);
      try {
        await verifyPortalPassword('Password1234!', excessiveN);
      } catch (err: unknown) {
        expect((err as PortalError).code).toBe('CRED_INVALID');
        expect((err as PortalError).status).toBe(500);
      }

      const unknownAlgo: StoredPortalCredential = {
        ...excessiveN,
        algo: 'argon2' as unknown as 'scrypt',
      };
      await expect(verifyPortalPassword('Password1234!', unknownAlgo)).rejects.toThrow(PortalError);
    });

    it('performs fakeVerifyPortalPassword returning false without errors (§2-6, §9-B 18)', async () => {
      const result = await fakeVerifyPortalPassword();
      expect(result.ok).toBe(false);
      expect(result.needsRehash).toBe(false);
    });
  });
});
