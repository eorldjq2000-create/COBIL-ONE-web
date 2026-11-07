import { createHash, createHmac } from 'node:crypto';
import { encodeS3Component } from './keys';

interface SigningRequest {
  method: string;
  url: URL;
  accessKeyId: string;
  secretAccessKey: string;
  body?: Uint8Array;
  headers?: Record<string, string>;
  region?: string;
  date?: Date;
}

const sha256 = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex');
const hmac = (key: string | Uint8Array, value: string) => createHmac('sha256', key).update(value).digest();

export function signS3Request(request: SigningRequest): Record<string, string> {
  const { method, url, accessKeyId, secretAccessKey, region = 'auto' } = request;
  const timestamp = (request.date ?? new Date()).toISOString().replace(/[:-]|\.\d{3}/g, '');
  const date = timestamp.slice(0, 8);
  const payloadHash = sha256(request.body ?? new Uint8Array());
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(request.headers ?? {})) {
    headers[name.toLowerCase()] = value.trim().replace(/\s+/g, ' ');
  }
  headers.host = url.host;
  headers['x-amz-date'] = timestamp;
  headers['x-amz-content-sha256'] = payloadHash;
  const names = Object.keys(headers).sort();
  const signedHeaders = names.join(';');
  const canonicalHeaders = names.map((name) => `${name}:${headers[name]}\n`).join('');
  const query = Array.from(url.searchParams, ([name, value]) =>
    [encodeS3Component(name), encodeS3Component(value)])
    .sort(([a, av], [b, bv]) => a < b ? -1 : a > b ? 1 : av < bv ? -1 : av > bv ? 1 : 0)
    .map(([name, value]) => `${name}=${value}`).join('&');
  // S3는 객체 키의 중복 슬래시나 인코딩을 정규화하지 않는다.
  const canonical = [method, url.pathname, query, canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = `${date}/${region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', timestamp, scope, sha256(canonical)].join('\n');
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, date), region), 's3'), 'aws4_request');
  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope},` +
    `SignedHeaders=${signedHeaders},Signature=${signature}`;
  return headers;
}
