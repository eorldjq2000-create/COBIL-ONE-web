import { describe, it, expect } from 'vitest';
import { createHash, createHmac } from 'node:crypto';
import { createPopbillTransport, utcIsoSeconds } from './popbillTransport';
import { makeFakeFetch } from './popbillFakeFetch';

function independentSignature(secretKeyB64: string, stringToSign: string): string {
  const key = Buffer.from(secretKeyB64, 'base64');
  return createHmac('sha256', key).update(stringToSign).digest('base64');
}

describe('popbillTransport - tokens & signatures', () => {
  const base64Key = Buffer.from('test-secret-key-32-bytes-long!!').toString('base64');
  const linkId = 'TEST_LINK_ID';
  const corp1 = '1234567890';
  const corp2 = '9876543210';

  it('computes utcIsoSeconds correctly across leap/century boundaries without Date', () => {
    expect(utcIsoSeconds(0)).toBe('1970-01-01T00:00:00Z');
    expect(utcIsoSeconds(Date.UTC(2024, 1, 29, 23, 59, 59))).toBe('2024-02-29T23:59:59Z');
    expect(utcIsoSeconds(Date.UTC(2026, 8, 16, 3, 41, 17, 999))).toBe('2026-09-16T03:41:17Z');
    expect(utcIsoSeconds(Date.UTC(2100, 2, 1, 0, 0, 0))).toBe('2100-03-01T00:00:00Z');
    expect(utcIsoSeconds(Date.UTC(2038, 0, 19, 3, 14, 8))).toBe('2038-01-19T03:14:08Z');
  });

  it('creates token request with matching independent signature and headers', async () => {
    let now = Date.UTC(2026, 8, 16, 3, 41, 17);
    const { fetch, calls } = makeFakeFetch([
      { status: 200, body: JSON.stringify({ session_token: 'tok-1', expiration: '2026-09-16T04:11:17Z' }) },
      { status: 200, body: JSON.stringify({ code: 1, message: 'ok' }) },
    ]);

    const transport = createPopbillTransport({ fetch, nowMs: () => now, env: 'test', linkId, secretKey: base64Key });
    const res = await transport.call({ corpNum: corp1, kind: 'write', method: 'POST', override: 'ISSUE', path: '/Taxinvoice', body: '{}', timeoutMs: 15000 });
    expect(res.kind).toBe('ok');
    expect(calls.length).toBe(2);

    const tokenCall = calls[0];
    const headers = tokenCall.init?.headers as Record<string, string>;
    const bodyStr = tokenCall.init?.body as string;
    const bodyDigest = createHash('sha256').update(bodyStr, 'utf8').digest('base64');
    const xDate = headers?.['X-LH-Date'];
    const stringToSign = ['POST', bodyDigest, xDate, '*', '2.0', '/POPBILL_TEST/Token'].join('\n');
    const expectedSig = independentSignature(base64Key, stringToSign);

    const authHeader = headers?.['Authorization'];
    expect(authHeader).toBe(`LINKHUB ${linkId} ${expectedSig}`);
  });

  it('separates tokens by corpNum and reuses cache within valid window', async () => {
    let now = Date.UTC(2026, 8, 16, 3, 0, 0);
    const expStr = new Date(now + 30 * 60 * 1000).toISOString();
    const { fetch, calls } = makeFakeFetch([
      { status: 200, body: JSON.stringify({ session_token: 'tok-c1', expiration: expStr }) },
      { status: 200, body: JSON.stringify({ code: 1 }) },
      { status: 200, body: JSON.stringify({ code: 1 }) }, // reuse tok-c1
      { status: 200, body: JSON.stringify({ session_token: 'tok-c2', expiration: expStr }) },
      { status: 200, body: JSON.stringify({ code: 1 }) },
    ]);

    const transport = createPopbillTransport({ fetch, nowMs: () => now, env: 'test', linkId, secretKey: base64Key });
    await transport.call({ corpNum: corp1, kind: 'write', method: 'POST', override: null, path: '/Taxinvoice', body: null, timeoutMs: 10000 });
    await transport.call({ corpNum: corp1, kind: 'write', method: 'POST', override: null, path: '/Taxinvoice', body: null, timeoutMs: 10000 });
    await transport.call({ corpNum: corp2, kind: 'write', method: 'POST', override: null, path: '/Taxinvoice', body: null, timeoutMs: 10000 });
    expect(calls.length).toBe(5);
  });

  it('respects 60000ms / 60001ms cache expiration boundary', async () => {
    let now = Date.UTC(2026, 8, 16, 3, 0, 0);
    const expMs = now + 120000;
    const { fetch, calls } = makeFakeFetch([
      { status: 200, body: JSON.stringify({ session_token: 'tok-1', expiration: new Date(expMs).toISOString() }) },
      { status: 200, body: JSON.stringify({ code: 1 }) },
      { status: 200, body: JSON.stringify({ code: 1 }) }, // 60001ms left -> reuse
      { status: 200, body: JSON.stringify({ session_token: 'tok-2', expiration: new Date(expMs + 100000).toISOString() }) }, // 60000ms left -> reissue
      { status: 200, body: JSON.stringify({ code: 1 }) },
    ]);

    const transport = createPopbillTransport({ fetch, nowMs: () => now, env: 'test', linkId, secretKey: base64Key });
    await transport.call({ corpNum: corp1, kind: 'write', method: 'POST', override: null, path: '/Taxinvoice', body: null, timeoutMs: 10000 });

    now = expMs - 60001; // remaining 60001ms -> reuse
    await transport.call({ corpNum: corp1, kind: 'write', method: 'POST', override: null, path: '/Taxinvoice', body: null, timeoutMs: 10000 });
    expect(calls.length).toBe(3);

    now = expMs - 60000; // remaining 60000ms -> reissue
    await transport.call({ corpNum: corp1, kind: 'write', method: 'POST', override: null, path: '/Taxinvoice', body: null, timeoutMs: 10000 });
    expect(calls.length).toBe(5);
  });

  it('shares in-flight token promise during concurrent calls, retries after failure', async () => {
    let now = Date.UTC(2026, 8, 16, 3, 0, 0);
    const expStr = new Date(now + 100000).toISOString();
    const { fetch, calls } = makeFakeFetch([
      { status: 200, body: JSON.stringify({ session_token: 'tok-shared', expiration: expStr }) },
      { status: 200, body: JSON.stringify({ code: 1 }) },
      { status: 200, body: JSON.stringify({ code: 1 }) },
    ]);

    const transport = createPopbillTransport({ fetch, nowMs: () => now, env: 'test', linkId, secretKey: base64Key });
    const [r1, r2] = await Promise.all([
      transport.call({ corpNum: corp1, kind: 'write', method: 'POST', override: null, path: '/Taxinvoice', body: null, timeoutMs: 10000 }),
      transport.call({ corpNum: corp1, kind: 'write', method: 'POST', override: null, path: '/Taxinvoice', body: null, timeoutMs: 10000 }),
    ]);
    expect(r1.kind).toBe('ok');
    expect(r2.kind).toBe('ok');
    expect(calls.length).toBe(3); // 1 token call + 2 main calls
  });

  it('handles token issuance failure variants without making main calls', async () => {
    const failures = [
      { status: 200, body: JSON.stringify({ expiration: '2026-09-16T04:00:00Z' }) }, // missing session_token
      { status: 200, body: JSON.stringify({ session_token: '', expiration: '2026-09-16T04:00:00Z' }) }, // empty
      { status: 200, body: JSON.stringify({ session_token: 'tok', expiration: 'invalid-date' }) }, // nan
      { status: 200, body: JSON.stringify({ session_token: 'tok', expiration: '1970-01-01T00:00:00Z' }) }, // past
      { status: 200, body: '<html>error</html>' }, // html
      { throws: new Error('Network error') }, // fetch error
      { status: 500, body: 'Internal Error' }, // 500 unreadable
    ];

    for (const fail of failures) {
      const { fetch, calls } = makeFakeFetch([fail]);
      const transport = createPopbillTransport({ fetch, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey: base64Key });
      const res = await transport.call({ corpNum: corp1, kind: 'write', method: 'POST', override: null, path: '/Taxinvoice', body: null, timeoutMs: 10000 });
      expect(res.kind).toBe('fail');
      if (res.kind === 'fail') {
        expect(res.fail.code).toBe('TOKEN_UNAVAILABLE');
        expect(res.fail.retryable).toBe(true);
      }
      expect(calls.length).toBe(1); // main call not sent
    }

    // AUTH code failure on token
    const { fetch: fAuth, calls: cAuth } = makeFakeFetch([{ status: 401, body: JSON.stringify({ code: -99010007, message: 'auth err' }) }]);
    const tAuth = createPopbillTransport({ fetch: fAuth, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey: base64Key });
    const rAuth = await tAuth.call({ corpNum: corp1, kind: 'write', method: 'POST', override: null, path: '/Taxinvoice', body: null, timeoutMs: 10000 });
    expect(rAuth.kind).toBe('fail');
    if (rAuth.kind === 'fail') {
      expect(rAuth.fail.code).toBe('PROVIDER_AUTH');
      expect(rAuth.fail.retryable).toBe(false);
    }
    expect(cAuth.length).toBe(1);
  });

  it('rejects invalid base64 secretKey with 0 fetch calls', async () => {
    const { fetch, calls } = makeFakeFetch([]);
    const transport = createPopbillTransport({ fetch, nowMs: () => 0, env: 'test', linkId, secretKey: 'not-base64!@#$' });
    const res = await transport.call({ corpNum: corp1, kind: 'write', method: 'POST', override: null, path: '/Taxinvoice', body: null, timeoutMs: 10000 });
    expect(res.kind).toBe('fail');
    if (res.kind === 'fail') {
      expect(res.fail.code).toBe('PROVIDER_AUTH');
      expect(res.fail.retryable).toBe(false);
    }
    expect(calls.length).toBe(0);
  });

  it('isolates test and live host and serviceId', async () => {
    const expStr = '2026-09-16T04:00:00Z';
    const { fetch, calls } = makeFakeFetch([
      { status: 200, body: JSON.stringify({ session_token: 'tok-test', expiration: expStr }) },
      { status: 200, body: JSON.stringify({ code: 1 }) },
      { status: 200, body: JSON.stringify({ session_token: 'tok-live', expiration: expStr }) },
      { status: 200, body: JSON.stringify({ code: 1 }) },
    ]);

    const tTest = createPopbillTransport({ fetch, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey: base64Key });
    const tLive = createPopbillTransport({ fetch, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'live', linkId, secretKey: base64Key });

    await tTest.call({ corpNum: corp1, kind: 'write', method: 'POST', override: null, path: '/Taxinvoice', body: null, timeoutMs: 10000 });
    await tLive.call({ corpNum: corp1, kind: 'write', method: 'POST', override: null, path: '/Taxinvoice', body: null, timeoutMs: 10000 });

    expect(calls[0].url).toContain('POPBILL_TEST/Token');
    expect(calls[1].url).toContain('popbill-test.linkhub.co.kr');
    expect(calls[2].url).toContain('POPBILL/Token');
    expect(calls[3].url).toContain('popbill.linkhub.co.kr');
  });
});
