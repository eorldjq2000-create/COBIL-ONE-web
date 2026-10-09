/**
 * EDI SFTP Relay HMAC Signing & Verification
 * Pure function: Constant-time comparison, canonical timestamp.nonce.sha256hex(body)
 */

import crypto from 'crypto';

export interface RelaySignParams {
  timestamp: number | string;
  nonce: string;
  body: string | Buffer;
}

export interface RelaySignHeaders {
  'x-relay-timestamp': string;
  'x-relay-nonce': string;
  'x-relay-signature': string;
  [key: string]: string | string[] | undefined;
}

export interface RelaySignResult {
  signature: string;
  canonical: string;
  headers: RelaySignHeaders;
}

export type RelayVerifyErrorCode =
  | 'MISSING_HEADERS'
  | 'TIMESTAMP_OUT_OF_RANGE'
  | 'NONCE_REUSED'
  | 'INVALID_SIGNATURE';

export interface RelayVerifySuccess {
  ok: true;
  code: 'OK';
  timestamp: number;
  nonce: string;
  statusCode: 200;
}

export interface RelayVerifyFailure {
  ok: false;
  code: RelayVerifyErrorCode;
  error: string;
  statusCode: 401;
}

export type RelayVerifyResult = RelayVerifySuccess | RelayVerifyFailure;

export type SeenNonceChecker = ((nonce: string) => boolean) | Set<string>;

export function computeBodyHash(body: string | Buffer): string {
  const buf = typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function computeCanonicalString(
  timestamp: number | string,
  nonce: string,
  body: string | Buffer
): string {
  const bodyHash = computeBodyHash(body);
  return `${timestamp}.${nonce}.${bodyHash}`;
}

export function computeHmacSignature(secret: string, canonical: string): string {
  return crypto.createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');
}

export function signRelayRequest(
  secret: string,
  { timestamp, nonce, body }: RelaySignParams
): RelaySignResult {
  const tsStr = String(timestamp);
  const canonical = computeCanonicalString(tsStr, nonce, body);
  const signature = computeHmacSignature(secret, canonical);

  return {
    signature,
    canonical,
    headers: {
      'x-relay-timestamp': tsStr,
      'x-relay-nonce': nonce,
      'x-relay-signature': signature,
    },
  };
}

function getHeaderValue(
  headers: Record<string, string | string[] | undefined> | Headers,
  targetKey: string
): string | undefined {
  if (typeof (headers as Headers)?.get === 'function') {
    return (headers as Headers).get(targetKey) ?? undefined;
  }
  const rec = headers as Record<string, string | string[] | undefined>;
  const lower = targetKey.toLowerCase();
  for (const [k, v] of Object.entries(rec)) {
    if (k.toLowerCase() === lower) {
      if (Array.isArray(v)) return v[0];
      return v;
    }
  }
  return undefined;
}

export function verifyRelayRequest(
  secret: string,
  headers: Record<string, string | string[] | undefined> | Headers,
  body: string | Buffer,
  nowMs: number,
  seenNonce?: SeenNonceChecker
): RelayVerifyResult {
  const tsStr = getHeaderValue(headers, 'x-relay-timestamp');
  const nonce = getHeaderValue(headers, 'x-relay-nonce');
  const signature = getHeaderValue(headers, 'x-relay-signature');

  if (!tsStr || !nonce || !signature) {
    return {
      ok: false,
      code: 'MISSING_HEADERS',
      error: 'Missing required HMAC headers (timestamp, nonce, signature)',
      statusCode: 401,
    };
  }

  const tsNum = Number(tsStr);
  if (Number.isNaN(tsNum)) {
    return {
      ok: false,
      code: 'TIMESTAMP_OUT_OF_RANGE',
      error: 'Timestamp is not a valid number',
      statusCode: 401,
    };
  }

  // Allowed clock window is +/- 5 minutes (300,000 ms)
  const diff = Math.abs(nowMs - tsNum);
  if (diff > 300_000) {
    return {
      ok: false,
      code: 'TIMESTAMP_OUT_OF_RANGE',
      error: `Timestamp out of acceptable window: diff ${diff}ms > 300000ms`,
      statusCode: 401,
    };
  }

  if (seenNonce) {
    const isReused = seenNonce instanceof Set ? seenNonce.has(nonce) : seenNonce(nonce);
    if (isReused) {
      return {
        ok: false,
        code: 'NONCE_REUSED',
        error: `Nonce '${nonce}' has already been used`,
        statusCode: 401,
      };
    }
  }

  const expectedCanonical = computeCanonicalString(tsStr, nonce, body);
  const expectedSig = computeHmacSignature(secret, expectedCanonical);

  const sigBuf = Buffer.from(signature, 'hex');
  const expectedBuf = Buffer.from(expectedSig, 'hex');

  // Reject immediately if lengths differ without throwing
  if (sigBuf.length !== expectedBuf.length || sigBuf.length === 0) {
    return {
      ok: false,
      code: 'INVALID_SIGNATURE',
      error: 'Signature length mismatch or empty',
      statusCode: 401,
    };
  }

  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return {
      ok: false,
      code: 'INVALID_SIGNATURE',
      error: 'Signature verification failed',
      statusCode: 401,
    };
  }

  return {
    ok: true,
    code: 'OK',
    timestamp: tsNum,
    nonce,
    statusCode: 200,
  };
}
