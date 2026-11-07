import { describe, it, expect } from 'vitest';
import { presignUrl } from '../presign';

describe('presignUrl (AWS SigV4 Presigned URL)', () => {
  it('AWS S3 공식 문서 예제(test.txt, GET)의 서명 및 URL과 완벽히 일치해야 한다', () => {
    const urlString = presignUrl({
      method: 'GET',
      bucket: 'examplebucket',
      key: 'test.txt',
      endpointHost: 'examplebucket.s3.amazonaws.com',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      region: 'us-east-1',
      expiresSec: 86400,
      now: new Date('2013-05-24T00:00:00Z'),
    });

    const url = new URL(urlString);
    expect(url.origin).toBe('https://examplebucket.s3.amazonaws.com');
    expect(url.pathname).toBe('/test.txt');
    expect(url.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
    expect(url.searchParams.get('X-Amz-Credential')).toBe('AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request');
    expect(url.searchParams.get('X-Amz-Date')).toBe('20130524T000000Z');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('86400');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('host');
    expect(url.searchParams.get('X-Amz-Signature')).toBe(
      'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404'
    );
  });

  it('Cloudflare R2 구조(accountId, path-style) URL 및 서명을 정상 생성해야 한다', () => {
    const urlString = presignUrl({
      method: 'PUT',
      bucket: 'cobil-docs',
      key: 'comp-1/doc-uuid-1234',
      accountId: 'cf-acc-123',
      accessKeyId: 'cf-key-id',
      secretAccessKey: 'cf-secret-key-test',
      expiresSec: 900,
      now: new Date('2026-11-08T01:00:00Z'),
    });

    const url = new URL(urlString);
    expect(url.origin).toBe('https://cf-acc-123.r2.cloudflarestorage.com');
    expect(url.pathname).toBe('/cobil-docs/comp-1/doc-uuid-1234');
    expect(url.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('host');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('위험한 키(경로 탐색 ../ 등)는 assertSafeObjectKey에 의해 즉시 거부되어야 한다', () => {
    expect(() =>
      presignUrl({
        method: 'GET',
        bucket: 'bucket',
        key: '../secret.txt',
        accountId: 'acc',
        accessKeyId: 'key',
        secretAccessKey: 'sec',
        expiresSec: 300,
      })
    ).toThrow('Invalid object key');
  });
});
