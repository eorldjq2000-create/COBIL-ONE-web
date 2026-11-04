import { describe, it, expect } from 'vitest';
import crypto from 'crypto';
import {
  encryptSecret,
  decryptSecret,
  envelopeVersion,
  currentKeyVersion,
  TaxCryptoError,
  TaxCryptoEnv,
} from './taxCrypto';

function independentGolden(version: number, secret: string, iv: Buffer, plain: string): string {
  const salt = 'cobil-popbill-key-v' + version;
  const key = crypto.scryptSync(secret, salt, 32, { N: 16384, r: 8, p: 1 });
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from('global_apis/popbill_auth_key/v' + version, 'utf8'));
  const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return 'v' + version + '.' + iv.toString('base64url') + '.' + tag.toString('base64url') + '.' + ct.toString('base64url');
}

const GOLDEN_V1 = 'v1.AAECAwQFBgcICQoL.vz2nZxKTjwdLCPuqchzNzw.7ojt0dBbXYZ2FfJgAkPDaR4';
const GOLDEN_V2 = 'v2.AAECAwQFBgcICQoL.IUmbq6d6FedP-D4ZIiOMew.ibx2J_SDUSmcEaIMg9E-X48';

describe('taxCrypto Golden Vectors & Features', () => {
  const secretA = 'a'.repeat(32);
  const secretC = 'c'.repeat(32);
  const iv12 = Buffer.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);

  it('matches independent calculation and literal golden vectors (V1 & V2)', () => {
    const envV1: TaxCryptoEnv = { POPBILL_KEY_ENCRYPTION_VERSION: '1', POPBILL_KEY_ENCRYPTION_SECRET: secretA };
    const resV1 = encryptSecret('test-secret-key-1', envV1, { iv: iv12 });
    expect(resV1).toBe(independentGolden(1, secretA, iv12, 'test-secret-key-1'));
    expect(resV1).toBe(GOLDEN_V1);

    const envV2: TaxCryptoEnv = { POPBILL_KEY_ENCRYPTION_VERSION: '2', POPBILL_KEY_ENCRYPTION_SECRET: secretC };
    const resV2 = encryptSecret('test-secret-key-2', envV2, { iv: iv12 });
    expect(resV2).toBe(independentGolden(2, secretC, iv12, 'test-secret-key-2'));
    expect(resV2).toBe(GOLDEN_V2);
  });

  it('roundtrip & randomized IV behavior', () => {
    const env: TaxCryptoEnv = { POPBILL_KEY_ENCRYPTION_VERSION: '1', POPBILL_KEY_ENCRYPTION_SECRET: secretA };
    const e1 = encryptSecret('my-secret-key', env);
    const e2 = encryptSecret('my-secret-key', env);
    expect(e1).not.toBe(e2);
    expect(decryptSecret(e1, env)).toBe('my-secret-key');
    expect(decryptSecret(e2, env)).toBe('my-secret-key');
  });

  it('tamper detection: tag, cipherText, IV, v, and AAD', () => {
    const env: TaxCryptoEnv = { POPBILL_KEY_ENCRYPTION_VERSION: '1', POPBILL_KEY_ENCRYPTION_SECRET: secretA };
    const env2WithPrev: TaxCryptoEnv = {
      POPBILL_KEY_ENCRYPTION_VERSION: '2',
      POPBILL_KEY_ENCRYPTION_SECRET: secretC,
      POPBILL_KEY_ENCRYPTION_SECRET_PREV: secretA,
    };
    const parts = GOLDEN_V1.split('.');

    const mutate = (str: string) => (str.endsWith('A') ? str.slice(0, -1) + 'B' : str.slice(0, -1) + 'A');
    expect(() => decryptSecret([parts[0], parts[1], mutate(parts[2]), parts[3]].join('.'), env)).toThrow('DECRYPT_FAILED');
    expect(() => decryptSecret([parts[0], parts[1], parts[2], mutate(parts[3])].join('.'), env)).toThrow('DECRYPT_FAILED');
    expect(() => decryptSecret([parts[0], mutate(parts[1]), parts[2], parts[3]].join('.'), env)).toThrow('DECRYPT_FAILED');

    // v changed from v1 to v2: either VERSION_UNSUPPORTED or DECRYPT_FAILED (AAD mismatch)
    const vChanged = ['v2', parts[1], parts[2], parts[3]].join('.');
    expect(() => decryptSecret(vChanged, env)).toThrow('VERSION_UNSUPPORTED');
    expect(() => decryptSecret(vChanged, env2WithPrev)).toThrow('DECRYPT_FAILED');
  });

  it('envelope formatting and validation rejects malformed tokens', () => {
    const env: TaxCryptoEnv = { POPBILL_KEY_ENCRYPTION_VERSION: '1', POPBILL_KEY_ENCRYPTION_SECRET: secretA };
    const invalidList = [
      '', 'v1.a.b', 'v1.a.b.c.d', 'v0.AAECAwQFBgcICQoL.tag.ct', 'v01.AAECAwQFBgcICQoL.tag.ct',
      'vx.AAECAwQFBgcICQoL.tag.ct',
      'v1.' + Buffer.alloc(11).toString('base64url') + '.AAECAwQFBgcICQoLDA0ODw.AA',
      'v1.AAECAwQFBgcICQoL.' + Buffer.alloc(15).toString('base64url') + '.AA',
      'v1.AAECAwQFBgcICQoL+.tag.ct', 'v1.AAECAwQFBgcICQoL=.tag.ct', ' v1.AAECAwQFBgcICQoL.tag.ct ',
    ];
    for (const bad of invalidList) {
      expect(() => decryptSecret(bad, env)).toThrow('ENVELOPE_INVALID');
      expect(envelopeVersion(bad)).toBeNull();
    }
    expect(envelopeVersion(GOLDEN_V1)).toBe(1);
    expect(envelopeVersion(GOLDEN_V2)).toBe(2);
  });

  it('keyring rotation across versions (n -> n+1)', () => {
    const env1: TaxCryptoEnv = { POPBILL_KEY_ENCRYPTION_VERSION: '1', POPBILL_KEY_ENCRYPTION_SECRET: secretA };
    const env2: TaxCryptoEnv = {
      POPBILL_KEY_ENCRYPTION_VERSION: '2',
      POPBILL_KEY_ENCRYPTION_SECRET: secretC,
      POPBILL_KEY_ENCRYPTION_SECRET_PREV: secretA,
    };
    const env2NoPrev: TaxCryptoEnv = { POPBILL_KEY_ENCRYPTION_VERSION: '2', POPBILL_KEY_ENCRYPTION_SECRET: secretC };
    const env3: TaxCryptoEnv = {
      POPBILL_KEY_ENCRYPTION_VERSION: '3',
      POPBILL_KEY_ENCRYPTION_SECRET: 'd'.repeat(32),
      POPBILL_KEY_ENCRYPTION_SECRET_PREV: secretC,
    };

    const enc1 = encryptSecret('secret-content', env1);
    expect(decryptSecret(enc1, env2)).toBe('secret-content');
    expect(() => decryptSecret(enc1, env2NoPrev)).toThrow('VERSION_UNSUPPORTED');
    expect(() => decryptSecret(enc1, env3)).toThrow('VERSION_UNSUPPORTED');

    const enc2 = encryptSecret('new-content', env2);
    expect(enc2.startsWith('v2.')).toBe(true);
  });

  it('configuration & input validation errors', () => {
    const badVersions = [undefined, '0', '01', '1.5', 'abc'];
    for (const v of badVersions) {
      expect(() => currentKeyVersion({ POPBILL_KEY_ENCRYPTION_VERSION: v })).toThrow('KEY_NOT_CONFIGURED');
    }
    expect(() => encryptSecret('plain', { POPBILL_KEY_ENCRYPTION_VERSION: '1', POPBILL_KEY_ENCRYPTION_SECRET: 'short' }))
      .toThrow('KEY_NOT_CONFIGURED');
    expect(() => encryptSecret('plain', { POPBILL_KEY_ENCRYPTION_VERSION: '1' }))
      .toThrow('KEY_NOT_CONFIGURED');

    const validEnv: TaxCryptoEnv = { POPBILL_KEY_ENCRYPTION_VERSION: '1', POPBILL_KEY_ENCRYPTION_SECRET: secretA };
    expect(() => encryptSecret('', validEnv)).toThrow('INPUT_INVALID');
    expect(() => encryptSecret('x'.repeat(4097), validEnv)).toThrow('INPUT_INVALID');
    expect(() => encryptSecret('plain', validEnv, { iv: Buffer.alloc(11) })).toThrow('INPUT_INVALID');
  });

  it('error messages never leak secret, envelope, or plaintext', () => {
    const plain = 'super-confidential-tax-key';
    const secret = 's'.repeat(32);
    const env: TaxCryptoEnv = { POPBILL_KEY_ENCRYPTION_VERSION: '1', POPBILL_KEY_ENCRYPTION_SECRET: secret };
    try {
      decryptSecret('v1.invalid.envelope.format', env);
    } catch (e: any) {
      expect(e).toBeInstanceOf(TaxCryptoError);
      expect(e.message).toBe('ENVELOPE_INVALID');
      expect(String(e)).not.toContain(secret);
      expect(String(e)).not.toContain(plain);
    }
  });
});
