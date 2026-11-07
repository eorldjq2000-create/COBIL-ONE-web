import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServer, Server } from 'node:http';
import { createHash } from 'node:crypto';
import { R2ObjectStore } from '../../src/server/storage/objectStore';
import { signS3Request } from '../../src/server/storage/sigv4';

const credentials = { accessKeyId: 'example-access', secretAccessKey: 'example-secret' };
const config = { accountId: 'test-account', bucket: 'test-bucket', ...credentials };

describe('PGR4-H: R2 SigV4와 HTTP 전송', () => {
  let server: Server | undefined;
  afterEach(async () => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    if (server) {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server!.close((err) => err ? reject(err) : resolve()));
      server = undefined;
    }
  });

  it('AWS 공식 GET Object 예제의 Authorization 문자열과 일치한다', () => {
    // 공개된 예제 자격증명만 사용한다(실제 키가 아님).
    // https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sig-v4-header-based-auth.html
    const headers = signS3Request({
      method: 'GET', url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'),
      region: 'us-east-1', date: new Date('2013-05-24T00:00:00Z'),
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      headers: { Range: 'bytes=0-9' },
    });
    expect(headers.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request,' +
      'SignedHeaders=host;range;x-amz-content-sha256;x-amz-date,' +
      'Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41'
    );
  });

  it('127.0.0.1 서버에서 PUT/GET/DELETE하고 R2 URL·서명·바이트를 검증한다', async () => {
    const objects = new Map<string, Buffer>();
    const received: { method: string; url: string; mime?: string; hash?: string; auth?: string }[] = [];
    server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      const body = Buffer.concat(chunks);
      received.push({ method: req.method!, url: req.url!, mime: req.headers['content-type'],
        hash: req.headers['x-amz-content-sha256'] as string, auth: req.headers.authorization });
      if (req.method === 'PUT') objects.set(req.url!, body);
      if (req.method === 'DELETE') objects.delete(req.url!);
      if (req.method === 'GET') {
        if (!objects.has(req.url!)) { res.writeHead(404); res.end('private error details'); return; }
        res.end(objects.get(req.url!));
      } else {
        res.writeHead(204); res.end();
      }
    });
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No loopback port');
    const realFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => {
      const signedUrl = new URL(String(url));
      expect(signedUrl.origin).toBe('https://test-account.r2.cloudflarestorage.com');
      expect(init?.redirect).toBe('error');
      return realFetch(`http://127.0.0.1:${address.port}${signedUrl.pathname}`, init);
    });
    const key = "imports/회사/space %2C ?#+'().csv";
    const body = Buffer.from([0, 13, 10, 255, 128]);
    const store = new R2ObjectStore(config);
    await store.put(key, body, 'text/csv');
    expect(await store.get(key)).toEqual(new Uint8Array(body));
    await store.delete(key);
    await expect(store.get(key)).rejects.toThrow('404');
    expect(received.map((r) => r.method)).toEqual(['PUT', 'GET', 'DELETE', 'GET']);
    expect(received[0].url).toBe('/test-bucket/imports/%ED%9A%8C%EC%82%AC/space%20%252C%20%3F%23%2B%27%28%29.csv');
    expect(received[0].hash).toBe(createHash('sha256').update(body).digest('hex'));
    expect(received[0].mime).toBe('text/csv');
    for (const req of received) expect(req.auth).toMatch(/\/auto\/s3\/aws4_request,SignedHeaders=.+,Signature=[a-f0-9]{64}$/);
    expect(fetchSpy).toHaveBeenCalledTimes(4);
  });

  it('AWS 공식 PUT Object 예제의 본문·인코딩·서명과 일치한다', () => {
    // https://docs.aws.amazon.com/AmazonS3/latest/developerguide/sig-v4-header-based-auth.html
    const headers = signS3Request({
      method: 'PUT', url: new URL('https://examplebucket.s3.amazonaws.com/test%24file.text'),
      body: Buffer.from('Welcome to Amazon S3.'), region: 'us-east-1', date: new Date('2013-05-24T00:00:00Z'),
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      headers: { Date: 'Fri, 24 May 2013 00:00:00 GMT', 'x-amz-storage-class': 'REDUCED_REDUNDANCY' },
    });
    expect(headers.authorization).toBe(
      'AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request,' +
      'SignedHeaders=date;host;x-amz-content-sha256;x-amz-date;x-amz-storage-class,' +
      'Signature=98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd'
    );
  });

  it.each(['put', 'get', 'delete'] as const)('%s는 10초 타임아웃을 적용한다', async (method) => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('timed out', 'TimeoutError'));
    const store = new R2ObjectStore(config);
    const operation = method === 'put' ? store.put('key', new Uint8Array([1]), 'text/plain') : store[method]('key');
    await expect(operation).rejects.toThrow();
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(fetchSpy.mock.calls[0][1]?.signal).toBe(timeout.mock.results[0].value);
  });

  it('HTTP 오류 응답의 내부 내용은 오류 메시지에 넣지 않는다', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('private details', { status: 503 }));
    await expect(new R2ObjectStore(config).get('key')).rejects.toThrow(/^Object store GET failed \(503\)$/);
  });
});
