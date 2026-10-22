/* eslint-disable no-restricted-syntax */
import { describe, it, expect } from 'vitest';
import type { ProviderInvoice } from './providerInvoice';
import { createPopbillProvider } from './popbillProvider';
import { createPopbillTransport } from './popbillTransport';
import { makeFakeFetch } from './popbillFakeFetch';

function makeInv(): ProviderInvoice {
  return {
    writeDate: '20261022',
    chargeDirection: 'BUY',
    issueType: '역발행',
    taxType: '과세',
    supplyCostTotal: '10000',
    taxTotal: '1000',
    totalAmount: '11000',
    invoicerCorpNum: '1234567890',
    invoicerCorpName: '테스트',
    invoicerCEOName: '홍길동',
    invoicerAddr: '서울',
    invoiceeCorpNum: '9876543210',
    invoiceeCorpName: '테스트2',
    invoiceeCEOName: '이순신',
    invoiceeAddr: '부산',
    itemList: [],
  };
}

describe('popbillProvider - NOT_IMPLEMENTED methods with 0 fetch calls', () => {
  const secretKey = Buffer.from('test-secret-key-32-bytes-long!!').toString('base64');
  const linkId = 'TEST_LINK';
  const corp = '1234567890';

  it('rejects registRequest and cancelRequest with ProviderNotImplemented', async () => {
    const { fetch, calls } = makeFakeFetch([]);
    const transport = createPopbillTransport({ fetch, nowMs: () => 0, env: 'test', linkId, secretKey });
    const provider = createPopbillProvider({ transport });

    await expect(provider.registRequest(corp, 'KEY-1', makeInv())).rejects.toMatchObject({
      code: 'NOT_IMPLEMENTED',
      method: 'registRequest',
      message: '구현되지 않았습니다',
    });

    await expect(provider.cancelRequest(corp, 'BUY', 'KEY-1', '취소')).rejects.toMatchObject({
      code: 'NOT_IMPLEMENTED',
      method: 'cancelRequest',
      message: '구현되지 않았습니다',
    });
    expect(calls.length).toBe(0);
  });

  it('rejects all 6 member methods with ProviderNotImplemented and 0 fetch calls', async () => {
    const { fetch, calls } = makeFakeFetch([]);
    const transport = createPopbillTransport({ fetch, nowMs: () => 0, env: 'test', linkId, secretKey });
    const provider = createPopbillProvider({ transport });

    const checks = [
      { name: 'checkIsMember', fn: () => provider.checkIsMember(corp) },
      {
        name: 'joinMember',
        fn: () =>
          provider.joinMember({
            corpNum: corp,
            corpName: '회사',
            ceoName: '대표',
            addr: '주소',
            bizType: '업태',
            bizClass: '종목',
            userId: 'uid',
            password: 'pwd',
            contactName: '담당',
            email: 'a@b.com',
          }),
      },
      { name: 'getCertPopupUrl', fn: () => provider.getCertPopupUrl(corp, 'uid') },
      { name: 'getCertExpireDate', fn: () => provider.getCertExpireDate(corp) },
      { name: 'getSsoUrl', fn: () => provider.getSsoUrl(corp, 'uid') },
      { name: 'findLinkedUserId', fn: () => provider.findLinkedUserId(corp) },
    ];

    for (const check of checks) {
      await expect(check.fn()).rejects.toMatchObject({
        code: 'NOT_IMPLEMENTED',
        method: check.name,
        message: '구현되지 않았습니다',
      });
      expect(calls.length).toBe(0);
    }
  });
});
