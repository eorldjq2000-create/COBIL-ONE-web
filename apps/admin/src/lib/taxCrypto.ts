import { scryptSync, createCipheriv, createDecipheriv, randomBytes } from 'crypto';

export type TaxCryptoErrorCode =
  | 'KEY_NOT_CONFIGURED'
  | 'INPUT_INVALID'
  | 'ENVELOPE_INVALID'
  | 'VERSION_UNSUPPORTED'
  | 'DECRYPT_FAILED';

export class TaxCryptoError extends Error {
  code: TaxCryptoErrorCode;

  constructor(code: TaxCryptoErrorCode) {
    super(code);
    this.name = 'TaxCryptoError';
    this.code = code;
  }
}

export interface TaxCryptoEnv {
  POPBILL_KEY_ENCRYPTION_VERSION?: string;
  POPBILL_KEY_ENCRYPTION_SECRET?: string;
  POPBILL_KEY_ENCRYPTION_SECRET_PREV?: string;
  [key: string]: string | undefined;
}

export function currentKeyVersion(env: TaxCryptoEnv): number {
  const raw = env.POPBILL_KEY_ENCRYPTION_VERSION;
  if (typeof raw !== 'string' || !/^[1-9][0-9]{0,5}$/.test(raw)) {
    throw new TaxCryptoError('KEY_NOT_CONFIGURED');
  }
  return parseInt(raw, 10);
}

export function encryptSecret(
  plain: string,
  env: TaxCryptoEnv,
  opts?: { iv?: Buffer }
): string {
  if (typeof plain !== 'string' || plain.length === 0 || plain.length > 4096) {
    throw new TaxCryptoError('INPUT_INVALID');
  }

  const n = currentKeyVersion(env);
  const secret = env.POPBILL_KEY_ENCRYPTION_SECRET;
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new TaxCryptoError('KEY_NOT_CONFIGURED');
  }

  let iv: Buffer;
  if (opts && opts.iv !== undefined) {
    if (!Buffer.isBuffer(opts.iv) || opts.iv.length !== 12) {
      throw new TaxCryptoError('INPUT_INVALID');
    }
    iv = opts.iv;
  } else {
    iv = randomBytes(12);
  }

  const salt = 'cobil-popbill-key-v' + n;
  const key = scryptSync(secret, salt, 32, { N: 16384, r: 8, p: 1 });
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const aad = Buffer.from('global_apis/popbill_auth_key/v' + n, 'utf8');
  cipher.setAAD(aad);

  const cipherText = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return 'v' + n + '.' + iv.toString('base64url') + '.' + tag.toString('base64url') + '.' + cipherText.toString('base64url');
}

export function envelopeVersion(envelope: unknown): number | null {
  if (typeof envelope !== 'string') return null;
  const parts = envelope.split('.');
  if (parts.length !== 4) return null;
  const vMatch = parts[0].match(/^v([1-9][0-9]{0,5})$/);
  if (!vMatch) return null;

  for (let i = 1; i < 4; i++) {
    const p = parts[i];
    if (p.length === 0) return null;
    try {
      const buf = Buffer.from(p, 'base64url');
      if (buf.toString('base64url') !== p) return null;
      if (i === 1 && buf.length !== 12) return null;
      if (i === 2 && buf.length !== 16) return null;
      if (i === 3 && buf.length < 1) return null;
    } catch {
      return null;
    }
  }

  return parseInt(vMatch[1], 10);
}

export function decryptSecret(envelope: string, env: TaxCryptoEnv): string {
  if (typeof envelope !== 'string') {
    throw new TaxCryptoError('ENVELOPE_INVALID');
  }
  const parts = envelope.split('.');
  if (parts.length !== 4) {
    throw new TaxCryptoError('ENVELOPE_INVALID');
  }
  const vMatch = parts[0].match(/^v([1-9][0-9]{0,5})$/);
  if (!vMatch) {
    throw new TaxCryptoError('ENVELOPE_INVALID');
  }

  let ivBuf: Buffer;
  let tagBuf: Buffer;
  let ctBuf: Buffer;
  try {
    ivBuf = Buffer.from(parts[1], 'base64url');
    tagBuf = Buffer.from(parts[2], 'base64url');
    ctBuf = Buffer.from(parts[3], 'base64url');
    if (
      parts[1].length === 0 || ivBuf.toString('base64url') !== parts[1] || ivBuf.length !== 12 ||
      parts[2].length === 0 || tagBuf.toString('base64url') !== parts[2] || tagBuf.length !== 16 ||
      parts[3].length === 0 || ctBuf.toString('base64url') !== parts[3] || ctBuf.length < 1
    ) {
      throw new TaxCryptoError('ENVELOPE_INVALID');
    }
  } catch (e) {
    if (e instanceof TaxCryptoError) throw e;
    throw new TaxCryptoError('ENVELOPE_INVALID');
  }

  const v = parseInt(vMatch[1], 10);
  const n = currentKeyVersion(env);
  let secret: string | undefined;

  if (v === n) {
    secret = env.POPBILL_KEY_ENCRYPTION_SECRET;
  } else if (n > 1 && v === n - 1) {
    secret = env.POPBILL_KEY_ENCRYPTION_SECRET_PREV;
  } else {
    throw new TaxCryptoError('VERSION_UNSUPPORTED');
  }

  if (secret === undefined) {
    throw new TaxCryptoError('VERSION_UNSUPPORTED');
  }
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new TaxCryptoError('KEY_NOT_CONFIGURED');
  }

  const salt = 'cobil-popbill-key-v' + v;
  const key = scryptSync(secret, salt, 32, { N: 16384, r: 8, p: 1 });
  const aad = Buffer.from('global_apis/popbill_auth_key/v' + v, 'utf8');

  try {
    const decipher = createDecipheriv('aes-256-gcm', key, ivBuf);
    decipher.setAAD(aad);
    decipher.setAuthTag(tagBuf);
    const decrypted = Buffer.concat([decipher.update(ctBuf), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    throw new TaxCryptoError('DECRYPT_FAILED');
  }
}
