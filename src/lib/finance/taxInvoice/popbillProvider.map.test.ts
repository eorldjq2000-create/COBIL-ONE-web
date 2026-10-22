import { describe, it, expect } from 'vitest';
import type { ProviderInvoice } from './providerInvoice';
import {
  buildIssueRequest,
  buildCancelIssueRequest,
  buildInfoRequest,
  mapVendor,
  mapIssueOk,
  mapCancelOk,
  mapInfoOk,
} from './popbillProvider.map';
import { VENDOR_CODE_TABLE, STATE_TABLE } from './popbillSpec';

function makeBaseInv(overrides: Partial<ProviderInvoice> = {}): ProviderInvoice {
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

describe('popbillProvider.map', () => {
  it('buildIssueRequest transforms fields, enforces fixed values, excludes emails, validates detailList limit', () => {
    const inv = makeBaseInv({
      taxType: '영세율',
      invoicerEmail: 'test1@example.com',
      invoiceeEmail: 'test2@example.com',
      itemList: Array.from({ length: 99 }, (_, i) => ({
        serialNum: i + 1, itemName: `item-${i}`, spec: 'spec', qty: '1', unitCost: '100', supplyCost: '100', tax: '0',
      })),
    });

    const res = buildIssueRequest('MGT-01', inv);
    expect('method' in res).toBe(true);
    if ('method' in res) {
      expect(res.method).toBe('POST');
      expect(res.override).toBe('ISSUE');
      expect(res.path).toBe('/Taxinvoice');
      const body = JSON.parse(res.body!);
      expect(body.chargeDirection).toBe('정과금');
      expect(body.purposeType).toBe('영수');
      expect(body.invoiceeType).toBe('사업자');
      expect(body.taxType).toBe('영세');
      expect(body.invoicerMgtKey).toBe('MGT-01');
      expect(body.detailList.length).toBe(99);
      expect(body.invoicerEmail).toBeUndefined();
      expect(body.invoiceeEmail).toBeUndefined();
    }

    const inv100 = makeBaseInv({
      itemList: Array.from({ length: 100 }, (_, i) => ({
        serialNum: i + 1, itemName: `i-${i}`, spec: '', qty: '1', unitCost: '1', supplyCost: '1', tax: '0',
      })),
    });
    expect(buildIssueRequest('MGT-01', inv100)).toEqual({
      ok: false, retryable: false, code: 'INVALID_INPUT', message: '입력값이 올바르지 않습니다: invoice', retryAfterSec: null, vendorCode: null,
    });

    expect(buildIssueRequest('MGT-01', makeBaseInv({ issueType: '위수탁' as any }))).toEqual({
      ok: false, retryable: false, code: 'INVALID_INPUT', message: '입력값이 올바르지 않습니다: invoice', retryAfterSec: null, vendorCode: null,
    });
  });

  it('buildIssueRequest handles modifyCode and orgConfirmNum pairs strictly', () => {
    const validApproval = '20261022-41000000-12345678';
    for (let c = 1; c <= 6; c++) {
      const res = buildIssueRequest('MGT-M', makeBaseInv({ modifyCode: c, orgConfirmNum: validApproval }));
      expect('method' in res).toBe(true);
      if ('method' in res) {
        const body = JSON.parse(res.body!);
        expect(body.modifyCode).toBe(c);
        expect(body.orgNTSConfirmNum).toBe('202610224100000012345678');
      }
    }

    const badModifies = [
      { modifyCode: 1 },
      { orgConfirmNum: validApproval },
      { modifyCode: 0, orgConfirmNum: validApproval },
      { modifyCode: 7, orgConfirmNum: validApproval },
      { modifyCode: 1.5, orgConfirmNum: validApproval },
      { modifyCode: '1' as any, orgConfirmNum: validApproval },
      { modifyCode: 1, orgConfirmNum: '20261022-41000000-1234567' },
      { modifyCode: 1, orgConfirmNum: '20261022-41000000-ABCDEFGH' },
    ];
    for (const b of badModifies) {
      expect(buildIssueRequest('MGT-M', makeBaseInv(b))).toEqual({
        ok: false, retryable: false, code: 'INVALID_INPUT', message: '입력값이 올바르지 않습니다: invoice', retryAfterSec: null, vendorCode: null,
      });
    }
  });

  it('buildCancelIssueRequest and buildInfoRequest encode URI parameters', () => {
    const cancelReq = buildCancelIssueRequest('SELL', 'MGT/01?A', '취소 메모');
    expect(cancelReq.method).toBe('POST');
    expect(cancelReq.override).toBe('CANCELISSUE');
    expect(cancelReq.path).toBe('/Taxinvoice/SELL/MGT%2F01%3FA');
    expect(JSON.parse(cancelReq.body!)).toEqual({ memo: '취소 메모' });

    const infoReq = buildInfoRequest('SELL', 'MGT/01?A');
    expect(infoReq.method).toBe('GET');
    expect(infoReq.override).toBeNull();
    expect(infoReq.path).toBe('/Taxinvoice/SELL/MGT%2F01%3FA');
    expect(infoReq.body).toBeNull();
  });

  it('mapVendor iterates all VENDOR_CODE_TABLE keys and handles context separation', () => {
    for (const [codeStr, category] of Object.entries(VENDOR_CODE_TABLE)) {
      const num = Number(codeStr);
      const res = mapVendor({ code: num, message: 'vendor err' }, 'write');
      if (category === 'DUPLICATE') expect((res as any).code).toBe('DUPLICATE_MGT_KEY');
      else if (category === 'NOT_FOUND') expect((res as any).code).toBe('PROVIDER_REJECTED');
      else if (category === 'TOKEN_EXPIRED') {
        expect((res as any).code).toBe('PROVIDER_AUTH');
        expect((res as any).retryable).toBe(true);
      } else if (category === 'AUTH') {
        expect((res as any).code).toBe('PROVIDER_AUTH');
        expect((res as any).retryable).toBe(false);
      } else if (category === 'POINTS') expect((res as any).code).toBe('POINTS_INSUFFICIENT');
      else if (category === 'CERT') expect((res as any).code).toBe('CERT_NOT_REGISTERED');
    }

    expect(mapVendor({ code: -11000005, message: 'not found' }, 'read-info')).toEqual({ notFound: true });
    const outside = mapVendor({ code: -99999999, message: 'custom' }, 'write');
    expect((outside as any).code).toBe('PROVIDER_REJECTED');
  });

  it('mapIssueOk and mapCancelOk parse code 1 and normalize approval number', () => {
    expect(mapCancelOk({ code: 1 })).toEqual({ ok: true });
    expect(mapCancelOk({ code: 2 }).ok).toBe(false);

    expect(mapIssueOk({ code: 1, ntsConfirmNum: '20261022-41000000-12345678' })).toEqual({ ok: true, ntsConfirmNum: '202610224100000012345678' });
    expect(mapIssueOk({ code: 1, ntsConfirmNum: '202610224100000012345678' })).toEqual({ ok: true, ntsConfirmNum: '202610224100000012345678' });
    expect(mapIssueOk({ code: 1, ntsConfirmNum: 'invalid' })).toEqual({ ok: true, ntsConfirmNum: null });
    expect(mapIssueOk({ code: 1 })).toEqual({ ok: true, ntsConfirmNum: null });
    expect(mapIssueOk({ code: -1 }).ok).toBe(false);
  });

  it('mapInfoOk traverses STATE_TABLE and handles approval validations and ntsconfirmNum', () => {
    for (const entry of STATE_TABLE) {
      const res = mapInfoOk({ stateCode: entry.stateCode, ntsconfirmNum: '202610224100000012345678', ntsresult: 'SUC001' });
      expect(res.ok).toBe(true);
      if (res.ok && !res.notFound) {
        expect(res.state.stateCode).toBe(entry.stateCode);
        expect(res.state.ntsStatus).toBe(entry.ntsStatus);
        expect(res.state.reverse).toBe(entry.reverse);
        expect(res.state.ntsResultCode).toBe('SUC001');
      }
    }

    const bad304 = mapInfoOk({ stateCode: 304, ntsconfirmNum: 'invalid' });
    expect(bad304.ok).toBe(false);
    if (!bad304.ok) expect(bad304.code).toBe('BAD_RESPONSE');

    for (const weird of [999, '300', 1.5, null, undefined]) {
      const r = mapInfoOk({ stateCode: weird });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.code).toBe('UNKNOWN_STATE_CODE');
    }
  });
});
