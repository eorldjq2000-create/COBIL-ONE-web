import { describe, it, expect, beforeEach } from 'vitest';
import type { ProviderInvoice } from './providerInvoice';
import {
  createMockProvider,
  resetMockStore,
  type MockStore,
} from './mockProvider';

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

describe('mockProvider.cancel', () => {
  const corp = '1234567890';
  const key = 'MGT-CANCEL-01';

  beforeEach(() => {
    resetMockStore();
  });

  it('cancels unconfirmed issue and transitions to canceled', async () => {
    const store: MockStore = new Map();
    const provider = createMockProvider(store);
    await provider.registIssue(corp, key, makeInv({ invoicerCorpNum: corp }));

    const cancelRes = await provider.cancelIssue(corp, 'SELL', key, '단순 변심');
    expect(cancelRes).toEqual({ ok: true });

    // Canceled record cannot be cancelled again
    const reCancel = await provider.cancelIssue(corp, 'SELL', key, '재취소 시도');
    expect(reCancel).toEqual({
      ok: false,
      retryable: false,
      code: 'PROVIDER_REJECTED',
      message: '취소할 수 없는 상태입니다',
      retryAfterSec: null,
      vendorCode: null,
    });
  });

  it('rejects cancellation on non-existent key', async () => {
    const store: MockStore = new Map();
    const provider = createMockProvider(store);
    const res = await provider.cancelIssue(corp, 'SELL', 'NO-SUCH-KEY', '취소');
    expect(res).toEqual({
      ok: false,
      retryable: false,
      code: 'PROVIDER_REJECTED',
      message: '취소할 수 없는 상태입니다',
      retryAfterSec: null,
      vendorCode: null,
    });
  });

  it('rejects cancellation after confirmed (polls >= 2)', async () => {
    const store: MockStore = new Map();
    const provider = createMockProvider(store);
    await provider.registIssue(corp, key, makeInv({ invoicerCorpNum: corp }));

    // Poll 1: WAITING (100)
    await provider.getInfo(corp, 'SELL', key);
    // Poll 2: SUCCESS (300) - confirmed
    await provider.getInfo(corp, 'SELL', key);

    const res = await provider.cancelIssue(corp, 'SELL', key, '확정 후 취소');
    expect(res).toEqual({
      ok: false,
      retryable: false,
      code: 'PROVIDER_REJECTED',
      message: '취소할 수 없는 상태입니다',
      retryAfterSec: null,
      vendorCode: null,
    });
  });

  it('separates SELL and BUY key spaces for cancellation', async () => {
    const store: MockStore = new Map();
    const provider = createMockProvider(store);
    const sameKey = 'SHARED-KEY-1';

    await provider.registIssue(corp, sameKey, makeInv({ invoicerCorpNum: corp, chargeDirection: 'SELL' }));
    await provider.registRequest(corp, sameKey, makeInv({ invoiceeCorpNum: corp, chargeDirection: 'BUY', issueType: '역발행' }));

    // Canceling SELL should not cancel BUY
    const resSell = await provider.cancelIssue(corp, 'SELL', sameKey, 'SELL 취소');
    expect(resSell).toEqual({ ok: true });

    const buyInfo = await provider.getInfo(corp, 'BUY', sameKey);
    expect(buyInfo.ok && !buyInfo.notFound && buyInfo.state.reverse === 'REQUESTED').toBe(true);
  });

  it('rejects invalid inputs without modifying store', async () => {
    const store: MockStore = new Map();
    const provider = createMockProvider(store);
    await provider.registIssue(corp, key, makeInv({ invoicerCorpNum: corp }));

    const badInputs = [
      { c: '123', t: 'SELL', k: key, m: '메모', field: 'corpNum' },
      { c: corp, t: 'INVALID', k: key, m: '메모', field: 'mgtKey' },
      { c: corp, t: 'SELL', k: '', m: '메모', field: 'mgtKey' },
      { c: corp, t: 'SELL', k: 'A'.repeat(25), m: '메모', field: 'mgtKey' },
      { c: corp, t: 'SELL', k: key, m: '', field: 'memo' },
      { c: corp, t: 'SELL', k: key, m: 'B'.repeat(101), field: 'memo' },
      { c: corp, t: 'SELL', k: key, m: '메모\n줄바꿈', field: 'memo' },
    ];

    for (const b of badInputs) {
      const res = await provider.cancelIssue(b.c, b.t as any, b.k, b.m);
      expect(res).toEqual({
        ok: false,
        retryable: false,
        code: 'INVALID_INPUT',
        message: `입력값이 올바르지 않습니다: ${b.field}`,
        retryAfterSec: null,
        vendorCode: null,
      });
    }

    // Verify record is still intact and not canceled
    const info = await provider.getInfo(corp, 'SELL', key);
    expect(info.ok && !info.notFound && info.state.stateCode === 100).toBe(true);
  });
});
