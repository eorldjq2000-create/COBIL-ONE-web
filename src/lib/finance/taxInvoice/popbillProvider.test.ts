import { describe, it, expect } from 'vitest';
import type { ProviderInvoice } from './providerInvoice';
import { createPopbillProvider } from './popbillProvider';
import { createPopbillTransport } from './popbillTransport';
import { makeFakeFetch } from './popbillFakeFetch';

function makeInv(overrides: Partial<ProviderInvoice> = {}): ProviderInvoice {
  return {
    writeDate: '20261022',
    chargeDirection: 'SELL',
    issueType: '정발행',
    taxType: '과세',
    supplyCostTotal: '10000',
    taxTotal: '1000',
    totalAmount: '11000',
    invoicerCorpNum: '1234567890',
    invoicerCorpName: '공급자',
    invoicerCEOName: '홍길동',
    invoicerAddr: '서울시',
    invoiceeCorpNum: '9876543210',
    invoiceeCorpName: '수급자',
    invoiceeCEOName: '이순신',
    invoiceeAddr: '부산시',
    itemList: [],
    ...overrides,
  };
}

describe('popbillProvider - end to end with fake fetch', () => {
  const secretKey = Buffer.from('test-secret-key-32-bytes-long!!').toString('base64');
  const linkId = 'TEST_LINK';
  const corp = '1234567890';
  const key = 'MGT-E2E-01';
  const validToken = { status: 200, body: JSON.stringify({ session_token: 'tok-e2e', expiration: '2026-09-16T04:00:00Z' }) };

  it('registIssue normal issues token and posts /Taxinvoice with ISSUE override', async () => {
    const { fetch, calls } = makeFakeFetch([
      validToken,
      { status: 200, body: JSON.stringify({ code: 1, message: 'ok', ntsConfirmNum: '20261022-41000000-12345678' }) },
    ]);
    const transport = createPopbillTransport({ fetch, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey });
    const provider = createPopbillProvider({ transport });

    const res = await provider.registIssue(corp, key, makeInv({ invoicerCorpNum: corp }));
    expect(res).toEqual({ ok: true, ntsConfirmNum: '202610224100000012345678' });
    expect(calls.length).toBe(2);

    const issueCall = calls[1];
    const headers = issueCall.init?.headers as Record<string, string>;
    expect(issueCall.url).toContain('/Taxinvoice');
    expect(issueCall.init?.method).toBe('POST');
    expect(headers?.['Authorization']).toBe('Bearer tok-e2e');
    expect(headers?.['X-HTTP-Method-Override']).toBe('ISSUE');
  });

  it('cancelIssue and getInfo send correct paths and headers, getInfo has NO override header', async () => {
    const { fetch, calls } = makeFakeFetch([
      validToken,
      { status: 200, body: JSON.stringify({ code: 1 }) }, // cancel
      { status: 200, body: JSON.stringify({ stateCode: 300, ntsconfirmNum: '202610224100000012345678' }) }, // getInfo
    ]);
    const transport = createPopbillTransport({ fetch, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey });
    const provider = createPopbillProvider({ transport });

    const cRes = await provider.cancelIssue(corp, 'SELL', key, '취소 사유');
    expect(cRes).toEqual({ ok: true });
    const cHeaders = calls[1].init?.headers as Record<string, string>;
    expect(cHeaders?.['X-HTTP-Method-Override']).toBe('CANCELISSUE');
    expect(calls[1].url).toContain(`/Taxinvoice/SELL/${key}`);

    const iRes = await provider.getInfo(corp, 'SELL', key);
    expect(iRes.ok).toBe(true);
    expect(calls[2].init?.method).toBe('GET');
    const iHeaders = calls[2].init?.headers as Record<string, string>;
    expect(iHeaders?.['X-HTTP-Method-Override']).toBeUndefined();
  });

  it('same registIssue called twice issues two requests (멱등은 TI-4 몫이라는 사실 검증)', async () => {
    const { fetch, calls } = makeFakeFetch([
      validToken,
      { status: 200, body: JSON.stringify({ code: 1, ntsConfirmNum: '202610224100000012345678' }) },
      { status: 400, body: JSON.stringify({ code: -11001038, message: 'duplicate key' }) },
    ]);
    const transport = createPopbillTransport({ fetch, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey });
    const provider = createPopbillProvider({ transport });

    const r1 = await provider.registIssue(corp, key, makeInv({ invoicerCorpNum: corp }));
    expect(r1.ok).toBe(true);

    const r2 = await provider.registIssue(corp, key, makeInv({ invoicerCorpNum: corp }));
    expect(r2).toEqual({
      ok: false,
      retryable: false,
      code: 'DUPLICATE_MGT_KEY',
      message: 'duplicate key',
      retryAfterSec: null,
      vendorCode: '-11001038',
    });
    expect(calls.length).toBe(3); // 1 token + 2 issue calls
  });

  it('no automatic retry on write 5xx / timeout, subsequent getInfo resolves state or notFound', async () => {
    // 5xx on write -> 0 automatic retries
    const { fetch: f5xx, calls: c5xx } = makeFakeFetch([validToken, { status: 500, body: 'Server Error' }]);
    const t5xx = createPopbillTransport({ fetch: f5xx, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey });
    const p5xx = createPopbillProvider({ transport: t5xx });
    const r5xx = await p5xx.registIssue(corp, key, makeInv({ invoicerCorpNum: corp }));
    expect(r5xx).toEqual({ ok: 'unknown', code: 'PROVIDER_UNKNOWN', message: '응답을 분석할 수 없습니다' });
    expect(c5xx.length).toBe(2); // token + 1 issue only

    // getInfo after timeout: notFound (-11000005) vs ok
    const { fetch: fInfo } = makeFakeFetch([
      validToken,
      { status: 404, body: JSON.stringify({ code: -11000005, message: 'not found' }) },
      { status: 200, body: JSON.stringify({ stateCode: 300, ntsconfirmNum: '202610224100000012345678' }) },
    ]);
    const tInfo = createPopbillTransport({ fetch: fInfo, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey });
    const pInfo = createPopbillProvider({ transport: tInfo });

    const rNF = await pInfo.getInfo(corp, 'SELL', key);
    expect(rNF).toEqual({ ok: true, notFound: true });

    const rFound = await pInfo.getInfo(corp, 'SELL', key);
    expect(rFound.ok && !rFound.notFound).toBe(true);
  });

  it('maps all error variations to exact provider fail results', async () => {
    const errorCases = [
      { code: -99010005, expected: 'PROVIDER_AUTH' },
      { code: -99005005, expected: 'POINTS_INSUFFICIENT' },
      { code: -10004000, expected: 'CERT_NOT_REGISTERED' },
      { code: -12345678, expected: 'PROVIDER_REJECTED' },
    ];
    for (const ec of errorCases) {
      const { fetch } = makeFakeFetch([validToken, { status: 400, body: JSON.stringify({ code: ec.code, message: 'msg' }) }]);
      const transport = createPopbillTransport({ fetch, nowMs: () => Date.UTC(2026, 8, 16, 3, 0, 0), env: 'test', linkId, secretKey });
      const provider = createPopbillProvider({ transport });
      const res = await provider.registIssue(corp, key, makeInv({ invoicerCorpNum: corp }));
      expect(res.ok).toBe(false);
      if (res.ok === false) {
        expect(res.code).toBe(ec.expected);
      }
    }
  });
});
