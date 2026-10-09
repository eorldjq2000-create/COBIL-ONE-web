import { beforeEach, describe, expect, it } from 'vitest';
import { normalizeTrackingNo } from '../waybill/waybill';
import type { IssueRequest } from './issuer';
import { mockIssuer } from './mockIssuer';

function createMockReq(issueId: string, vendorOrderNo: string, contractCode = 'MOCK-OK-01'): IssueRequest {
  return {
    issueId,
    vendorOrderNo,
    ctx: {
      contract: {
        carrier_code: 'CJ',
        issuer: 'goodsflow',
        biz_reg_no: '123-45-67890',
        contract_code: contractCode,
        sender: { name: '송하인', phone: '0212345678', zip: '06236', address: '서울시 강남구' },
        default_fare_type: 'CREDIT',
      },
      serviceKey: 'test-key',
      mode: 'mock',
      timeoutMs: 5000,
    },
    recipient: { name: '수하인', phone: '01012345678', zip: '06236', address: '서울시 서초구' },
    parcel: { item_name: '상품A' },
  };
}

describe('mockIssuer (§11 시험 7, 27①)', () => {
  beforeEach(() => {
    mockIssuer.reset();
  });

  it('기본 속성: finalityMinutes는 120이어야 한다', () => {
    expect(mockIssuer.finalityMinutes).toBe(120);
    expect(mockIssuer.id).toBe('mock');
  });

  it('같은 issueId는 항상 같은 번호를 생성하고 normalizeTrackingNo를 통과한다', async () => {
    const req1 = createMockReq('ISSUE_100', 'V_ORDER_100');
    const res1 = await mockIssuer.issue(req1);
    const res2 = await mockIssuer.issue(req1);

    expect(res1.ok).toBe(true);
    expect(res2.ok).toBe(true);
    if (res1.ok === true && res2.ok === true) {
      expect(res1.trackingNumber).toBe(res2.trackingNumber);
      expect(res1.trackingNumber.startsWith('MOCK')).toBe(true);
      expect(normalizeTrackingNo(res1.trackingNumber)).toBe(res1.trackingNumber);
    }
  });

  describe('계약코드 접두어 11종 행동 검증', () => {
    it('1. MOCK-OK: 승인 및 정상 발행', async () => {
      const req = createMockReq('ISS_OK', 'V_OK', 'MOCK-OK');
      expect((await mockIssuer.checkContract(req.ctx)).approval).toBe('APPROVED');
      expect((await mockIssuer.issue(req)).ok).toBe(true);
    });

    it('2. MOCK-REJ: 계약 반려 및 발행 거부', async () => {
      const req = createMockReq('ISS_REJ', 'V_REJ', 'MOCK-REJ');
      expect((await mockIssuer.checkContract(req.ctx)).approval).toBe('REJECTED');
      const res = await mockIssuer.issue(req);
      expect(res).toEqual({ ok: false, retryable: false, code: 'CONTRACT_REJECTED', message: '계약이 반려 상태입니다.' });
    });

    it('3. MOCK-FAIL: 발행 명확한 거부(retryable: false)', async () => {
      const req = createMockReq('ISS_FAIL', 'V_FAIL', 'MOCK-FAIL');
      const res = await mockIssuer.issue(req);
      expect(res).toEqual({ ok: false, retryable: false, code: 'VENDOR_REJECTED', message: '모의 발행이 거부되었습니다.' });
    });

    it('4. MOCK-TIMEOUT: 첫 호출 unknown(TIMEOUT), lookup은 성공', async () => {
      const req = createMockReq('ISS_TIMEOUT', 'V_TIMEOUT', 'MOCK-TIMEOUT');
      const res = await mockIssuer.issue(req);
      expect(res.ok).toBe('unknown');
      if (res.ok === 'unknown') expect(res.code).toBe('TIMEOUT');
      expect((await mockIssuer.lookup(req.vendorOrderNo, req.ctx)).ok).toBe(true);
    });

    it('5. MOCK-DUP: 모든 박스에 동일한 송장번호 반환', async () => {
      const res1 = await mockIssuer.issue(createMockReq('ISS_DUP_1', 'V_DUP_1', 'MOCK-DUP'));
      const res2 = await mockIssuer.issue(createMockReq('ISS_DUP_2', 'V_DUP_2', 'MOCK-DUP'));
      expect(res1.ok).toBe(true);
      expect(res2.ok).toBe(true);
      if (res1.ok === true && res2.ok === true) {
        expect(res1.trackingNumber).toBe(res2.trackingNumber);
      }
    });

    it('6. MOCK-LONG: 21자 번호 반환', async () => {
      const res = await mockIssuer.issue(createMockReq('ISS_LONG', 'V_LONG', 'MOCK-LONG'));
      expect(res.ok).toBe(true);
      if (res.ok === true) expect(res.trackingNumber.length).toBe(21);
    });

    it('7. MOCK-BADBODY: 200 깨진 본문(unknown, BAD_BODY)', async () => {
      const res = await mockIssuer.issue(createMockReq('ISS_BAD', 'V_BAD', 'MOCK-BADBODY'));
      expect(res.ok).toBe('unknown');
      if (res.ok === 'unknown') expect(res.code).toBe('BAD_BODY');
    });

    it('8. MOCK-5XX: unknown HTTP_500', async () => {
      const res = await mockIssuer.issue(createMockReq('ISS_5XX', 'V_5XX', 'MOCK-5XX'));
      expect(res.ok).toBe('unknown');
      if (res.ok === 'unknown') expect(res.code).toBe('HTTP_500');
    });

    it('9. MOCK-429: ok: false, retryable: true, RATE_LIMITED', async () => {
      const res = await mockIssuer.issue(createMockReq('ISS_429', 'V_429', 'MOCK-429'));
      expect(res).toEqual({ ok: false, retryable: true, code: 'RATE_LIMITED', message: '업체 429 요청 한도 초과' });
    });

    it('10. MOCK-RESET: unknown CONNECTION_RESET', async () => {
      const res = await mockIssuer.issue(createMockReq('ISS_RST', 'V_RST', 'MOCK-RESET'));
      expect(res.ok).toBe('unknown');
      if (res.ok === 'unknown') expect(res.code).toBe('CONNECTION_RESET');
    });

    it('11. MOCK-LATE: 첫 lookup은 NOT_FOUND, 두 번째 lookup은 성공', async () => {
      const req = createMockReq('ISS_LATE', 'V_LATE', 'MOCK-LATE');
      expect((await mockIssuer.issue(req)).ok).toBe('unknown');

      const lookup1 = await mockIssuer.lookup(req.vendorOrderNo, req.ctx);
      expect(lookup1).toEqual({ ok: false, code: 'NOT_FOUND' });

      const lookup2 = await mockIssuer.lookup(req.vendorOrderNo, req.ctx);
      expect(lookup2.ok).toBe(true);
    });
  });

  describe('lookup 인자 검증 (§11 시험 27①)', () => {
    it('lookup에 vendorOrderNo 대신 issueId를 넘기면 NOT_FOUND를 반환한다', async () => {
      const req = createMockReq('ISS_ORDER_A_1', 'C1234567890123456789001', 'MOCK-OK');
      await mockIssuer.issue(req);

      // 정상: vendorOrderNo로 조회 시 성공
      expect((await mockIssuer.lookup('C1234567890123456789001', req.ctx)).ok).toBe(true);

      // 시험 27①: issueId로 조회 시 NOT_FOUND
      expect(await mockIssuer.lookup('ISS_ORDER_A_1', req.ctx)).toEqual({ ok: false, code: 'NOT_FOUND' });
    });
  });

  describe('취소(cancel) 시간 검증', () => {
    it('발행 후 10분 이내 취소는 성공한다', async () => {
      const req = createMockReq('ISS_CANCEL_1', 'V_CANCEL_1');
      expect((await mockIssuer.issue(req, 1000000)).ok).toBe(true);

      const cancelRes = await mockIssuer.cancel('REF_ISS_CANCEL_1', req.ctx, 1000000 + 500000); // 5분 후
      expect(cancelRes).toEqual({ ok: true });

      const lookupAfterCancel = await mockIssuer.lookup('V_CANCEL_1', req.ctx);
      expect(lookupAfterCancel).toEqual({ ok: false, code: 'CANCELED' });
    });

    it('발행 후 10분 초과 취소는 ALREADY_PICKED_UP을 반환한다', async () => {
      const req = createMockReq('ISS_CANCEL_2', 'V_CANCEL_2');
      expect((await mockIssuer.issue(req, 1000000)).ok).toBe(true);

      const cancelRes = await mockIssuer.cancel('REF_ISS_CANCEL_2', req.ctx, 1000000 + 600001); // 10분 1ms 후
      expect(cancelRes).toEqual({ ok: false, code: 'ALREADY_PICKED_UP', message: '발행 후 10분이 지나 집하 완료되었습니다.' });
    });
  });
});
