import { describe, it, expect } from 'vitest';
import type { ProviderInvoice } from './providerInvoice';
import { createMockProvider, type MockStore } from './mockProvider';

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

describe('mockProvider input rejection table', () => {
  const badCorpNums: unknown[] = [
    '123456789', // 9자리
    '12345678901', // 11자리
    '12345a7890', // 문자 포함
    '12345 7890', // 공백 포함
    '', // 빈 문자열
    null,
    1234567890, // 숫자 타입
  ];

  it('rejects invalid corpNum across all methods without storage change', async () => {
    const store: MockStore = new Map();
    const provider = createMockProvider(store);

    for (const bad of badCorpNums) {
      const inv = makeInv({ invoicerCorpNum: bad as string });
      const [rIssue, rReq, rCancel, rInfo] = await Promise.all([
        provider.registIssue(bad as string, 'TI-001', inv),
        provider.registRequest(bad as string, 'TI-001', inv),
        provider.cancelRequest(bad as string, 'BUY', 'TI-001', '메모'),
        provider.getInfo(bad as string, 'SELL', 'TI-001'),
      ]);

      expect(rIssue.ok === false && rIssue.code === 'INVALID_INPUT' && !rIssue.retryable).toBe(true);
      expect(rReq.ok === false && rReq.code === 'INVALID_INPUT' && !rReq.retryable).toBe(true);
      expect(rCancel.ok === false && rCancel.code === 'INVALID_INPUT' && !rCancel.retryable).toBe(true);
      expect(rInfo.ok === false && rInfo.code === 'INVALID_INPUT' && !rInfo.retryable).toBe(true);
      expect(store.size).toBe(0);
    }
  });

  const badMgtKeys: unknown[] = ['', 'A'.repeat(25), 'TI_202610_001', '관리번호-001', null];

  it('rejects invalid mgtKey without storage change', async () => {
    const store: MockStore = new Map();
    const provider = createMockProvider(store);
    const corpNum = '1234567890';
    const inv = makeInv({ invoicerCorpNum: corpNum });

    for (const bad of badMgtKeys) {
      const rIssue = await provider.registIssue(corpNum, bad as string, inv);
      const rInfo = await provider.getInfo(corpNum, 'SELL', bad as string);
      expect(rIssue.ok === false && rIssue.code === 'INVALID_INPUT' && !rIssue.retryable).toBe(true);
      expect(rInfo.ok === false && rInfo.code === 'INVALID_INPUT' && !rInfo.retryable).toBe(true);
      expect(store.size).toBe(0);
    }
  });

  const badMemos: unknown[] = ['', 'M'.repeat(101), 'memo\nwith\nnewlines'];

  it('rejects invalid memo in cancelRequest without storage change', async () => {
    const store: MockStore = new Map();
    const provider = createMockProvider(store);
    for (const bad of badMemos) {
      const res = await provider.cancelRequest('1234567890', 'BUY', 'TI-BUY-01', bad as string);
      expect(res.ok === false && res.code === 'INVALID_INPUT' && !res.retryable).toBe(true);
      expect(store.size).toBe(0);
    }
  });

  it('rejects direction mismatch (registIssue with BUY, registRequest with SELL)', async () => {
    const store: MockStore = new Map();
    const provider = createMockProvider(store);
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

    const rReq = await provider.registRequest(corp, 'TI-001', makeInv({ invoiceeCorpNum: corp, chargeDirection: 'SELL' }));
    expect(rReq).toEqual({
      ok: false,
      retryable: false,
      code: 'INVALID_INPUT',
      message: '입력값이 올바르지 않습니다: invoice',
      retryAfterSec: null,
      vendorCode: null,
    });
    expect(store.size).toBe(0);
  });

  it('rejects corpNum mismatch with invoice corp numbers', async () => {
    const store: MockStore = new Map();
    const provider = createMockProvider(store);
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

    const rReq = await provider.registRequest(corp, 'TI-001', makeInv({ invoiceeCorpNum: '9999999999', chargeDirection: 'BUY', issueType: '역발행' }));
    expect(rReq).toEqual({
      ok: false,
      retryable: false,
      code: 'CORPNUM_MISMATCH',
      message: '사업자번호가 서로 다릅니다',
      retryAfterSec: null,
      vendorCode: null,
    });
    expect(store.size).toBe(0);
  });

  it('rejects getInfo when mgtKeyType is outside SELL | BUY', async () => {
    const store: MockStore = new Map();
    const provider = createMockProvider(store);
    const res = await provider.getInfo('1234567890', 'INVALID' as any, 'TI-001');
    expect(res.ok === false && res.code === 'INVALID_INPUT' && !res.retryable).toBe(true);
    expect(store.size).toBe(0);
  });
});
