import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { goodsflowIssuer } from './goodsflowIssuer';
import {
  parseGoodsflowCancelResponse,
  parseGoodsflowIssueResponse,
} from './goodsflowIssuer.map';
import type { IssueRequest, ProviderCredentialContext } from './issuer';

const fixturesDir = path.join(__dirname, '__fixtures__/goodsflow');

function loadFixture(filename: string): string {
  return fs.readFileSync(path.join(fixturesDir, filename), 'utf8');
}

function createGoodsflowReq(serviceKey = 'SECRET_GOODSFLOW_KEY_888'): IssueRequest {
  const ctx: ProviderCredentialContext = {
    contract: {
      carrier_code: 'CJ',
      issuer: 'goodsflow',
      biz_reg_no: '123-45-67890',
      contract_code: 'GF-CONTRACT-001',
      sender: {
        name: '송하인',
        phone: '0212345678',
        zip: '06236',
        address: '서울시 강남구',
      },
      default_fare_type: 'CREDIT',
    },
    serviceKey,
    mode: 'test',
    timeoutMs: 5000,
  };

  return {
    issueId: 'GF_ISSUE_001',
    vendorOrderNo: 'C1234567890123456789001',
    ctx,
    recipient: {
      name: '수하인',
      phone: '01012345678',
      zip: '06236',
      address: '서울시 서초구',
    },
    parcel: {
      item_name: '상품B',
    },
  };
}

describe('goodsflowIssuer (§11 시험 8 - 고정 응답 변환 및 어댑터)', () => {
  it('기본 속성: id는 goodsflow, finalityMinutes는 120이다', () => {
    expect(goodsflowIssuer.id).toBe('goodsflow');
    expect(goodsflowIssuer.finalityMinutes).toBe(120);
  });

  describe('고정 응답 JSON 파싱', () => {
    it('success.json 파싱 시 ok:true 및 송장번호를 정상 반환한다', () => {
      const json = loadFixture('success.json');
      const res = parseGoodsflowIssueResponse(json, 200);

      expect(res.ok).toBe(true);
      if (res.ok === true) {
        expect(res.trackingNumber).toBe('601234567890');
        expect(res.issueRef).toBe('GF20261010001');
      }
    });

    it('auth_error.json(401) 파싱 시 ok:false, code:AUTH를 반환한다', () => {
      const json = loadFixture('auth_error.json');
      const res = parseGoodsflowIssueResponse(json, 401);

      expect(res.ok).toBe(false);
      if (res.ok === false) {
        expect(res.code).toBe('AUTH');
        expect(res.retryable).toBe(false);
      }
    });

    it('reject.json(400) 파싱 시 ok:false, retryable:false를 반환한다', () => {
      const json = loadFixture('reject.json');
      const res = parseGoodsflowIssueResponse(json, 400);

      expect(res.ok).toBe(false);
      if (res.ok === false) {
        expect(res.code).toBe('VALIDATION_ERROR');
        expect(res.retryable).toBe(false);
      }
    });

    it('invalid_tracking.json(21자) 파싱 시 ok:unknown, code:VENDOR_NUMBER_INVALID를 반환한다', () => {
      const json = loadFixture('invalid_tracking.json');
      const res = parseGoodsflowIssueResponse(json, 200);

      expect(res.ok).toBe('unknown');
      if (res.ok === 'unknown') {
        expect(res.code).toBe('VENDOR_NUMBER_INVALID');
      }
    });

    it('cancel_success.json 파싱 시 ok:true를 반환한다', () => {
      const json = loadFixture('cancel_success.json');
      const res = parseGoodsflowCancelResponse(json, 200);
      expect(res).toEqual({ ok: true });
    });

    it('cancel_already_picked.json 파싱 시 ok:false, code:ALREADY_PICKED_UP을 반환한다', () => {
      const json = loadFixture('cancel_already_picked.json');
      const res = parseGoodsflowCancelResponse(json, 200);
      expect(res.ok).toBe(false);
      if (res.ok === false) {
        expect(res.code).toBe('ALREADY_PICKED_UP');
      }
    });
  });

  describe('fetchFn을 통한 어댑터 통합 및 비밀값 누출 검증', () => {
    it('issue 호출 시 목 fetch를 통해 정상 처리되고 결과에 비밀값이 없다', async () => {
      const secret = 'TOP_SECRET_GOODSFLOW_KEY_777';
      const req = createGoodsflowReq(secret);

      const mockFetch: typeof fetch = async () => {
        return new Response(loadFixture('success.json'), { status: 200 });
      };

      const res = await goodsflowIssuer.issue(req, mockFetch);
      expect(res.ok).toBe(true);

      const resString = JSON.stringify(res);
      expect(resString.includes(secret)).toBe(false);
    });

    it('checkContract 호출 시 정상 승인을 확인한다', async () => {
      const req = createGoodsflowReq();
      const mockFetch: typeof fetch = async () => {
        return new Response(JSON.stringify({ success: true, code: 'SUCCESS' }), { status: 200 });
      };

      const res = await goodsflowIssuer.checkContract(req.ctx, mockFetch);
      expect(res.approval).toBe('APPROVED');
    });

    it('lookup 호출 시 정상 송장 조회를 확인한다', async () => {
      const req = createGoodsflowReq();
      const mockFetch: typeof fetch = async () => {
        return new Response(loadFixture('success.json'), { status: 200 });
      };

      const res = await goodsflowIssuer.lookup('C1234567890123456789001', req.ctx, mockFetch);
      expect(res.ok).toBe(true);
    });

    it('cancel 호출 시 취소 성공을 확인한다', async () => {
      const req = createGoodsflowReq();
      const mockFetch: typeof fetch = async () => {
        return new Response(loadFixture('cancel_success.json'), { status: 200 });
      };

      const res = await goodsflowIssuer.cancel('GF20261010001', req.ctx, mockFetch);
      expect(res).toEqual({ ok: true });
    });
  });
});
