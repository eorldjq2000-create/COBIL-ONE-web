import { createHash, createHmac } from 'node:crypto';
import { assertSafeObjectKey, encodeS3Component } from './keys';

export interface PresignOptions {
  method: 'PUT' | 'GET';
  bucket: string;
  key: string;
  expiresSec: number;
  accountId?: string;
  endpointHost?: string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  now?: Date;
}

const sha256 = (value: string | Uint8Array): string =>
  createHash('sha256').update(value).digest('hex');

const hmac = (key: string | Uint8Array, value: string): Buffer =>
  createHmac('sha256', key).update(value).digest();

export function presignUrl(options: PresignOptions): string {
  const { method, bucket, key, expiresSec, accessKeyId, secretAccessKey } = options;
  assertSafeObjectKey(key);

  const timestamp = (options.now ?? new Date()).toISOString().replace(/[:-]|\.\d{3}/g, '');
  const date = timestamp.slice(0, 8);
  const region = options.region ?? (options.accountId ? 'auto' : 'us-east-1');
  const scope = `${date}/${region}/s3/aws4_request`;

  let host: string;
  let pathname: string;
  const encodedKeyPath = key.split('/').map(encodeS3Component).join('/');

  if (options.endpointHost) {
    host = options.endpointHost;
    pathname = `/${encodedKeyPath}`;
  } else if (options.accountId) {
    host = `${options.accountId}.r2.cloudflarestorage.com`;
    pathname = `/${encodeS3Component(bucket)}/${encodedKeyPath}`;
  } else {
    host = `${bucket}.s3.amazonaws.com`;
    pathname = `/${encodedKeyPath}`;
  }

  const queryParams: Record<string, string> = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKeyId}/${scope}`,
    'X-Amz-Date': timestamp,
    'X-Amz-Expires': String(expiresSec),
    'X-Amz-SignedHeaders': 'host',
  };

  const sortedQueryString = Object.keys(queryParams)
    .sort()
    .map((k) => `${encodeS3Component(k)}=${encodeS3Component(queryParams[k])}`)
    .join('&');

  const canonicalHeaders = `host:${host}\n`;
  const signedHeaders = 'host';
  const payloadHash = 'UNSIGNED-PAYLOAD';

  const canonicalRequest = [
    method,
    pathname,
    sortedQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    timestamp,
    scope,
    sha256(canonicalRequest),
  ].join('\n');

  const signingKey = hmac(
    hmac(hmac(hmac(`AWS4${secretAccessKey}`, date), region), 's3'),
    'aws4_request'
  );

  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');

  return `https://${host}${pathname}?${sortedQueryString}&X-Amz-Signature=${signature}`;
}
