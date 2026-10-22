import { describe, it, expect } from 'vitest';
import { createPopbillTransport } from './popbillTransport';
import { makeFakeFetch } from './popbillFakeFetch';

describe('popbillTransport - http responses & classification', () => {
  const secretKey = Buffer.from('test-secret-key-32-bytes-long!!').toString('base64');
  const linkId = 'TEST_LINK';
  const corp = '1234567890';
  const validToken = { status: 200, body: JSON.stringify({ session_token: 'tok-http', expiration: '2026-09-16T04:00:00Z' }) };

  it('(a)(b)(c)(d) classifies HTTP 200 response variants for write and read', async () => {
    const { fetch } = makeFakeFetch([
      validToken,
      { status: 200, body: JSON.stringify({ code: 1, message: 'ok' }) }, // (a)
      { status: 200, body: '<html>invalid</html>' }, // (b) write
      { status: 200, body: '<html>invalid</html>' }, // (b) read
      { status: 200, body: JSON.stringify({ code: -11001038, message: 'dup' }) }, // (c)
      { status: 200, body: JSON.stringify({ message: 'no code' }) }, // (d) write
    ]);
    const t = createPopbillTransport({ fetch, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey });

    const rA = await t.call({ corpNum: corp, kind: 'write', method: 'POST', override: 'ISSUE', path: '/Taxinvoice', body: '{}', timeoutMs: 15000 });
    expect(rA.kind).toBe('ok');

    const rBWrite = await t.call({ corpNum: corp, kind: 'write', method: 'POST', override: 'ISSUE', path: '/Taxinvoice', body: '{}', timeoutMs: 15000 });
    expect(rBWrite).toEqual({ kind: 'unknown', unknown: { ok: 'unknown', code: 'BAD_RESPONSE', message: '응답을 분석할 수 없습니다' } });

    const rBRead = await t.call({ corpNum: corp, kind: 'read', method: 'GET', override: null, path: '/Taxinvoice/SELL/K', body: null, timeoutMs: 10000 });
    expect(rBRead.kind).toBe('fail');
    if (rBRead.kind === 'fail') expect(rBRead.fail.code).toBe('BAD_RESPONSE');

    const rC = await t.call({ corpNum: corp, kind: 'write', method: 'POST', override: 'ISSUE', path: '/Taxinvoice', body: '{}', timeoutMs: 15000 });
    expect(rC).toEqual({ kind: 'vendor', httpStatus: 200, code: -11001038, message: 'dup' });

    const rD = await t.call({ corpNum: corp, kind: 'write', method: 'POST', override: 'ISSUE', path: '/Taxinvoice', body: '{}', timeoutMs: 15000 });
    expect(rD.kind).toBe('unreadable');
  });

  it('(e) classifies HTTP error status codes with vendor code body and deletes token on TOKEN_EXPIRED', async () => {
    const statuses = [400, 401, 403, 404, 409, 422, 429, 500, 502, 503, 504, 599];
    const codes = [-99000026, -11001038, -11000005, -99005005, -10004000, -12345678];

    for (const status of statuses) {
      for (const code of codes) {
        const { fetch, calls } = makeFakeFetch([
          validToken,
          { status, body: JSON.stringify({ code, message: `error ${code}` }) },
          validToken, // if token expired, reissues
          { status: 200, body: JSON.stringify({ code: 1 }) },
        ]);
        const t = createPopbillTransport({ fetch, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey });
        const res = await t.call({ corpNum: corp, kind: 'write', method: 'POST', override: 'ISSUE', path: '/Taxinvoice', body: '{}', timeoutMs: 15000 });
        expect(res).toEqual({ kind: 'vendor', httpStatus: status, code, message: `error ${code}` });

        if (code === -99000026) {
          // Token should have been evicted -> next call fetches token again
          await t.call({ corpNum: corp, kind: 'write', method: 'POST', override: 'ISSUE', path: '/Taxinvoice', body: '{}', timeoutMs: 15000 });
          expect(calls.length).toBe(4);
        }
      }
    }
  });

  it('(f) classifies unreadable bodies on error statuses and does not leak raw body', async () => {
    const unreadableBodies = ['<html>err</html>', '', 'null', '[]', 'abc', JSON.stringify({ message: 'x' }), JSON.stringify({ code: '-11001038' }), JSON.stringify({ code: 1.5 })];
    for (const body of unreadableBodies) {
      const { fetch } = makeFakeFetch([validToken, { status: 500, body }]);
      const t = createPopbillTransport({ fetch, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey });
      const res = await t.call({ corpNum: corp, kind: 'write', method: 'POST', override: 'ISSUE', path: '/Taxinvoice', body: '{}', timeoutMs: 15000 });
      expect(res).toEqual({ kind: 'unreadable', httpStatus: 500 });
      if (body.length > 0) {
        expect(JSON.stringify(res)).not.toContain(body);
      }
    }
  });

  it('(g)(h) handles timeouts and fetch network errors for write and read', async () => {
    // Write hang -> NETWORK_OR_TIMEOUT
    const { fetch: fWriteHang } = makeFakeFetch([validToken, { hang: true }]);
    const tWriteHang = createPopbillTransport({ fetch: fWriteHang, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey });
    const rWH = await tWriteHang.call({ corpNum: corp, kind: 'write', method: 'POST', override: 'ISSUE', path: '/Taxinvoice', body: '{}', timeoutMs: 20 });
    expect(rWH.kind).toBe('unknown');
    if (rWH.kind === 'unknown') expect(rWH.unknown.code).toBe('NETWORK_OR_TIMEOUT');

    // Read hang -> PROVIDER_UNAVAILABLE
    const { fetch: fReadHang } = makeFakeFetch([validToken, { hang: true }]);
    const tReadHang = createPopbillTransport({ fetch: fReadHang, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey });
    const rRH = await tReadHang.call({ corpNum: corp, kind: 'read', method: 'GET', override: null, path: '/Taxinvoice/SELL/K', body: null, timeoutMs: 20 });
    expect(rRH.kind).toBe('fail');
    if (rRH.kind === 'fail') expect(rRH.fail.code).toBe('PROVIDER_UNAVAILABLE');

    // Fetch TypeError
    const { fetch: fTypeError } = makeFakeFetch([validToken, { throws: new TypeError('fetch failed') }]);
    const tTE = createPopbillTransport({ fetch: fTypeError, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey });
    const rTEWrite = await tTE.call({ corpNum: corp, kind: 'write', method: 'POST', override: 'ISSUE', path: '/Taxinvoice', body: '{}', timeoutMs: 15000 });
    expect(rTEWrite.kind).toBe('unknown');
  });

  it('(i)(j) scrubs secrets and control chars in vendor message, truncates to 100, no URL/header leaks', async () => {
    const rawMsg = `Err: secret=${secretKey}&link=${linkId}&token=tok-http\x00\x1f end ` + 'X'.repeat(120);
    const { fetch } = makeFakeFetch([validToken, { status: 400, body: JSON.stringify({ code: -11001038, message: rawMsg }) }]);
    const t = createPopbillTransport({ fetch, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey });
    const res = await t.call({ corpNum: corp, kind: 'write', method: 'POST', override: 'ISSUE', path: '/Taxinvoice', body: '{}', timeoutMs: 15000 });

    expect(res.kind).toBe('vendor');
    if (res.kind === 'vendor') {
      expect(res.message.length).toBeLessThanOrEqual(100);
      expect(res.message).not.toContain(secretKey);
      expect(res.message).not.toContain(linkId);
      expect(res.message).not.toContain('tok-http');
      expect(/[\u0000-\u001f\u007f]/.test(res.message)).toBe(false);
    }

    const dumped = JSON.stringify(res);
    expect(dumped).not.toContain('https://');
    expect(dumped).not.toContain('/Taxinvoice');
    expect(dumped).not.toContain('Authorization');
  });
});
