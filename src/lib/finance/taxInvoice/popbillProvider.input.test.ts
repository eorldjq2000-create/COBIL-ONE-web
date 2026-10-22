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
    invoicerCorpName: '테스트공급자',
    invoicerCEOName: '홍길동',
    invoicerAddr: '서울시',
    invoiceeCorpNum: '9876543210',
    invoiceeCorpName: '테스트수급자',
    invoiceeCEOName: '김철수',
    invoiceeAddr: '부산시',
    itemList: [],
    ...overrides,
  };
}

describe('popbillProvider input rejection table - 0 fetch calls', () => {
  const secretKey = Buffer.from('test-secret-key-32-bytes-long!!').toString('base64');
  const linkId = 'TEST_LINK';
  const badCorpNums: unknown[] = ['123456789', '12345678901', '12345a7890', '12345 7890', '', null, 1234567890];
  const badMgtKeys: unknown[] = ['', 'A'.repeat(25), 'TI_202610_001', '관리번호-001', null];
  const badMemos: unknown[] = ['', 'M'.repeat(101), 'memo\nwith\nnewlines'];

  it('rejects invalid corpNum with 0 fetch calls', async () => {
    const { fetch, calls } = makeFakeFetch([]);
    const transport = createPopbillTransport({ fetch, nowMs: () => 0, env: 'test', linkId, secretKey });
    const provider = createPopbillProvider({ transport });

    for (const bad of badCorpNums) {
      const inv = makeInv({ invoicerCorpNum: bad as string });
      const [rIssue, rCancel, rInfo] = await Promise.all([
        provider.registIssue(bad as string, 'TI-001', inv),
        provider.cancelIssue(bad as string, 'SELL', 'TI-001', '메모'),
        provider.getInfo(bad as string, 'SELL', 'TI-001'),
      ]);
      expect(rIssue.ok === false && rIssue.code === 'INVALID_INPUT' && !rIssue.retryable).toBe(true);
      expect(rCancel.ok === false && rCancel.code === 'INVALID_INPUT' && !rCancel.retryable).toBe(true);
      expect(rInfo.ok === false && rInfo.code === 'INVALID_INPUT' && !rInfo.retryable).toBe(true);
      expect(calls.length).toBe(0);
    }
  });

  it('rejects invalid mgtKey with 0 fetch calls', async () => {
    const { fetch, calls } = makeFakeFetch([]);
    const transport = createPopbillTransport({ fetch, nowMs: () => 0, env: 'test', linkId, secretKey });
    const provider = createPopbillProvider({ transport });
    const corpNum = '1234567890';
    const inv = makeInv({ invoicerCorpNum: corpNum });

    for (const bad of badMgtKeys) {
      const rIssue = await provider.registIssue(corpNum, bad as string, inv);
      const rCancel = await provider.cancelIssue(corpNum, 'SELL', bad as string, '메모');
      const rInfo = await provider.getInfo(corpNum, 'SELL', bad as string);
      expect(rIssue.ok === false && rIssue.code === 'INVALID_INPUT' && !rIssue.retryable).toBe(true);
      expect(rCancel.ok === false && rCancel.code === 'INVALID_INPUT' && !rCancel.retryable).toBe(true);
      expect(rInfo.ok === false && rInfo.code === 'INVALID_INPUT' && !rInfo.retryable).toBe(true);
      expect(calls.length).toBe(0);
    }
  });

  it('rejects invalid memo in cancelIssue with 0 fetch calls', async () => {
    const { fetch, calls } = makeFakeFetch([]);
    const transport = createPopbillTransport({ fetch, nowMs: () => 0, env: 'test', linkId, secretKey });
    const provider = createPopbillProvider({ transport });

    for (const bad of badMemos) {
      const res = await provider.cancelIssue('1234567890', 'SELL', 'TI-01', bad as string);
      expect(res.ok === false && res.code === 'INVALID_INPUT' && !res.retryable).toBe(true);
      expect(calls.length).toBe(0);
    }
  });

  it('rejects direction mismatch (registIssue with BUY) with 0 fetch calls', async () => {
    const { fetch, calls } = makeFakeFetch([]);
    const transport = createPopbillTransport({ fetch, nowMs: () => 0, env: 'test', linkId, secretKey });
    const provider = createPopbillProvider({ transport });
    const corp = '1234567890';

    const rIssue = await provider.registIssue(corp, 'TI-001', makeInv({ invoicerCorpNum: corp, chargeDirection: 'BUY' }));
    expect(rIssue).toEqual({
      ok: false,
      retryable: false,
      code: 'INVALID_INPUT',
      message: '입력값이 올바르지 않습니다: invoice',
      retryAfterSec: null,
      vendorCode: null,
    });
    expect(calls.length).toBe(0);
  });

  it('rejects corpNum mismatch with invoicerCorpNum with 0 fetch calls', async () => {
    const { fetch, calls } = makeFakeFetch([]);
    const transport = createPopbillTransport({ fetch, nowMs: () => 0, env: 'test', linkId, secretKey });
    const provider = createPopbillProvider({ transport });
    const corp = '1234567890';

    const rIssue = await provider.registIssue(corp, 'TI-001', makeInv({ invoicerCorpNum: '9999999999' }));
    expect(rIssue).toEqual({
      ok: false,
      retryable: false,
      code: 'CORPNUM_MISMATCH',
      message: '사업자번호가 서로 다릅니다',
      retryAfterSec: null,
      vendorCode: null,
    });
    expect(calls.length).toBe(0);
  });

  it('rejects invalid mgtKeyType in getInfo and cancelIssue with 0 fetch calls', async () => {
    const { fetch, calls } = makeFakeFetch([]);
    const transport = createPopbillTransport({ fetch, nowMs: () => 0, env: 'test', linkId, secretKey });
    const provider = createPopbillProvider({ transport });

    const rInfo = await provider.getInfo('1234567890', 'INVALID' as any, 'TI-001');
    expect(rInfo.ok === false && rInfo.code === 'INVALID_INPUT' && !rInfo.retryable).toBe(true);

    const rCancel = await provider.cancelIssue('1234567890', 'INVALID' as any, 'TI-001', '메모');
    expect(rCancel.ok === false && rCancel.code === 'INVALID_INPUT' && !rCancel.retryable).toBe(true);
    expect(calls.length).toBe(0);
  });

  it('rejects 위수탁 and invalid modifyCode pairings with 0 fetch calls', async () => {
    const { fetch, calls } = makeFakeFetch([]);
    const transport = createPopbillTransport({ fetch, nowMs: () => 0, env: 'test', linkId, secretKey });
    const provider = createPopbillProvider({ transport });
    const corp = '1234567890';

    const rW = await provider.registIssue(corp, 'TI-001', makeInv({ invoicerCorpNum: corp, issueType: '위수탁' as any }));
    expect(rW.ok === false && rW.code === 'INVALID_INPUT' && !rW.retryable).toBe(true);

    const rM = await provider.registIssue(corp, 'TI-001', makeInv({ invoicerCorpNum: corp, modifyCode: 1 }));
    expect(rM.ok === false && rM.code === 'INVALID_INPUT' && !rM.retryable).toBe(true);
    expect(calls.length).toBe(0);
  });
});
