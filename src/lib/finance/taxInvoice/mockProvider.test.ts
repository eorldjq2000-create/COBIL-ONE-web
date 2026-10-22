import { describe, it, expect, beforeEach } from 'vitest';
import type { ProviderInvoice } from './providerInvoice';
import { normalizeApprovalNo } from './validators';
import {
  createMockProvider,
  resetMockStore,
  defaultMockStore,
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

describe('mockProvider', () => {
  beforeEach(() => {
    resetMockStore();
  });

  it('corpNum ending in 0: registIssue success, poll transitions, duplicate rejection', async () => {
    const store: MockStore = new Map();
    const provider = createMockProvider(store);
    const corp = '1234567890';
    const key = 'TI-00010';
    const inv = makeInv({ invoicerCorpNum: corp, chargeDirection: 'SELL' });

    expect(await provider.registIssue(corp, key, inv)).toEqual({ ok: true, ntsConfirmNum: null });
    expect(store.size).toBe(1);

    expect(await provider.getInfo(corp, 'SELL', key)).toEqual({
      ok: true,
      notFound: false,
      state: { stateCode: 100, ntsStatus: 'WAITING', ntsConfirmNum: null, ntsResultCode: null, reverse: null },
    });

    const info2 = await provider.getInfo(corp, 'SELL', key);
    expect(info2.ok && !info2.notFound && info2.state.stateCode === 300 && info2.state.ntsStatus === 'SUCCESS').toBe(true);
    if (info2.ok && !info2.notFound) {
      expect(normalizeApprovalNo(info2.state.ntsConfirmNum).ok).toBe(true);
    }

    const info3 = await provider.getInfo(corp, 'SELL', key);
    expect(info3.ok && !info3.notFound && info3.state.stateCode === 300 && info3.state.ntsStatus === 'SUCCESS').toBe(true);

    const dup = await provider.registIssue(corp, key, inv);
    expect(dup).toEqual({
      ok: false,
      retryable: false,
      code: 'DUPLICATE_MGT_KEY',
      message: '이미 등록된 관리번호입니다',
      retryAfterSec: null,
      vendorCode: null,
    });
    expect(store.size).toBe(1);
  });

  it('corpNum ending in 1 (reject), 2 (unknown), 3 (failed), 4~9 (success)', async () => {
    const store: MockStore = new Map();
    const provider = createMockProvider(store);

    // End 1
    const r1 = await provider.registIssue('1234567891', 'TI-01', makeInv({ invoicerCorpNum: '1234567891' }));
    expect(r1).toEqual({
      ok: false,
      retryable: false,
      code: 'MOCK_REJECTED',
      message: '모의 발행 거부',
      retryAfterSec: null,
      vendorCode: null,
    });
    expect(store.size).toBe(0);
    expect(await provider.getInfo('1234567891', 'SELL', 'TI-01')).toEqual({ ok: true, notFound: true });

    // End 2
    const r2 = await provider.registIssue('1234567892', 'TI-02', makeInv({ invoicerCorpNum: '1234567892' }));
    expect(r2).toEqual({ ok: 'unknown', code: 'NETWORK_OR_TIMEOUT', message: '모의 결과 불명' });
    const i2 = await provider.getInfo('1234567892', 'SELL', 'TI-02');
    expect(i2.ok && !i2.notFound && i2.state.ntsStatus === 'WAITING').toBe(true);
    const dup2 = await provider.registIssue('1234567892', 'TI-02', makeInv({ invoicerCorpNum: '1234567892' }));
    expect(dup2.ok === false && dup2.code === 'DUPLICATE_MGT_KEY').toBe(true);

    // End 3
    await provider.registIssue('1234567893', 'TI-03', makeInv({ invoicerCorpNum: '1234567893' }));
    await provider.getInfo('1234567893', 'SELL', 'TI-03');
    expect(await provider.getInfo('1234567893', 'SELL', 'TI-03')).toEqual({
      ok: true,
      notFound: false,
      state: { stateCode: 400, ntsStatus: 'FAILED', ntsConfirmNum: null, ntsResultCode: 'MOCK_NTS_FAILED', reverse: null },
    });

    // End 4~9
    for (let d = 4; d <= 9; d++) {
      const c = `123456789${d}`;
      const res = await provider.registIssue(c, `TI-${d}`, makeInv({ invoicerCorpNum: c }));
      expect(res).toEqual({ ok: true, ntsConfirmNum: null });
    }
  });

  it('registRequest (BUY) transitions, cancelRequest, key & store separation', async () => {
    const store: MockStore = new Map();
    const provider = createMockProvider(store);

    // End 4: REFUSED
    const inv4 = makeInv({ invoiceeCorpNum: '1234567894', chargeDirection: 'BUY', issueType: '역발행' });
    await provider.registRequest('1234567894', 'TI-B4', inv4);
    const b1 = await provider.getInfo('1234567894', 'BUY', 'TI-B4');
    expect(b1.ok && !b1.notFound && b1.state.reverse === 'REQUESTED' && b1.state.stateCode === 110).toBe(true);
    const b2 = await provider.getInfo('1234567894', 'BUY', 'TI-B4');
    expect(b2.ok && !b2.notFound && b2.state.reverse === 'REFUSED' && b2.state.stateCode === 510 && b2.state.ntsStatus === 'FAILED').toBe(true);

    // End 5 & 0: ISSUED
    const inv5 = makeInv({ invoiceeCorpNum: '1234567895', chargeDirection: 'BUY', issueType: '역발행' });
    await provider.registRequest('1234567895', 'TI-B5', inv5);
    await provider.getInfo('1234567895', 'BUY', 'TI-B5');
    const b25 = await provider.getInfo('1234567895', 'BUY', 'TI-B5');
    expect(b25.ok && !b25.notFound && b25.state.reverse === 'ISSUED' && b25.state.stateCode === 300).toBe(true);

    // cancelRequest on REQUESTED vs 확정 뒤/없는 키/재취소
    const inv0 = makeInv({ invoiceeCorpNum: '1234567890', chargeDirection: 'BUY', issueType: '역발행' });
    await provider.registRequest('1234567890', 'TI-B0', inv0);
    expect(await provider.cancelRequest('1234567890', 'BUY', 'TI-B0', '변심')).toEqual({ ok: true });
    const canceled = await provider.getInfo('1234567890', 'BUY', 'TI-B0');
    expect(canceled.ok && !canceled.notFound && canceled.state.reverse === 'CANCELED' && canceled.state.stateCode === 500).toBe(true);
    expect((await provider.cancelRequest('1234567890', 'BUY', 'TI-B0', '재취소')).ok).toBe(false);
    expect((await provider.cancelRequest('9999999999', 'BUY', 'NONE', '없는키')).ok).toBe(false);
    expect((await provider.cancelRequest('1234567895', 'BUY', 'TI-B5', '확정취소')).ok).toBe(false);

    // Key space separation: same corp & mgtKey for SELL & BUY
    const corp = '1234567890';
    const sameKey = 'TI-SAME-01';
    await provider.registIssue(corp, sameKey, makeInv({ invoicerCorpNum: corp, chargeDirection: 'SELL' }));
    await provider.registRequest(corp, sameKey, makeInv({ invoiceeCorpNum: corp, chargeDirection: 'BUY', issueType: '역발행' }));
    const sInfo = await provider.getInfo(corp, 'SELL', sameKey);
    const buyInfo = await provider.getInfo(corp, 'BUY', sameKey);
    expect(sInfo.ok && !sInfo.notFound && sInfo.state.reverse === null).toBe(true);
    expect(buyInfo.ok && !buyInfo.notFound && buyInfo.state.reverse === 'REQUESTED').toBe(true);

    // Store separation
    const storeA: MockStore = new Map();
    const storeB: MockStore = new Map();
    const pA = createMockProvider(storeA);
    const pB = createMockProvider(storeB);
    await pA.registIssue(corp, 'TI-ISO', makeInv({ invoicerCorpNum: corp }));
    expect(storeA.size).toBe(1);
    expect(storeB.size).toBe(0);
    expect(await pB.getInfo(corp, 'SELL', 'TI-ISO')).toEqual({ ok: true, notFound: true });

    // default store reset
    const defP = createMockProvider();
    await defP.registIssue(corp, 'TI-DEF', makeInv({ invoicerCorpNum: corp }));
    expect(defaultMockStore.size).toBe(1);
    resetMockStore();
    expect(defaultMockStore.size).toBe(0);
  });
});
