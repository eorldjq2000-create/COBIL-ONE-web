import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { epostIssuer } from './epostIssuer';
import {
  parseEpostCancelResponse,
  parseEpostIssueResponse,
} from './epostIssuer.map';
import type { IssueRequest, ProviderCredentialContext } from './issuer';

const fixturesDir = path.join(__dirname, '__fixtures__/epost');

function loadFixture(filename: string): string {
  return fs.readFileSync(path.join(fixturesDir, filename), 'utf8');
}

function createEpostReq(serviceKey = 'SECRET_KEY_12345'): IssueRequest {
  const ctx: ProviderCredentialContext = {
    contract: {
      carrier_code: 'EPOST',
      issuer: 'epost',
      biz_reg_no: '123-45-67890',
      contract_code: 'EPOST-12345',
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
    issueId: 'EPOST_ISSUE_1',
    vendorOrderNo: 'REQ20261010001',
    ctx,
    recipient: {
      name: '수하인',
      phone: '01012345678',
      zip: '06236',
      address: '서울시 서초구',
    },
    parcel: {
      item_name: '테스트물품',
    },
  };
}

describe('epostIssuer (§11 시험 8 - 고정 응답 변환 및 어댑터)', () => {
  it('기본 속성: id는 epost, finalityMinutes는 120이다', () => {
    expect(epostIssuer.id).toBe('epost');
    expect(epostIssuer.finalityMinutes).toBe(120);
  });

  describe('고정 응답 XML 파싱', () => {
    it('success.xml 파싱 시 ok:true 및 송장번호를 정상 반환한다', () => {
      const xml = loadFixture('success.xml');
      const res = parseEpostIssueResponse(xml, 200);

      expect(res).toEqual({
        ok: true,
        trackingNumber: '6891234567890',
        issueRef: 'REQ20261010001',
        raw: undefined,
      });
    });

    it('auth_error.xml(401) 파싱 시 ok:false, code:AUTH를 반환한다', () => {
      const xml = loadFixture('auth_error.xml');
      const res = parseEpostIssueResponse(xml, 401);

      expect(res.ok).toBe(false);
      if (res.ok === false) {
        expect(res.code).toBe('AUTH');
        expect(res.retryable).toBe(false);
      }
    });

    it('reject.xml(400) 파싱 시 ok:false, retryable:false를 반환한다', () => {
      const xml = loadFixture('reject.xml');
      const res = parseEpostIssueResponse(xml, 400);

      expect(res.ok).toBe(false);
      if (res.ok === false) {
        expect(res.code).toBe('VAL-004');
        expect(res.retryable).toBe(false);
      }
    });

    it('invalid_tracking.xml(21자) 파싱 시 ok:unknown, code:VENDOR_NUMBER_INVALID를 반환한다', () => {
      const xml = loadFixture('invalid_tracking.xml');
      const res = parseEpostIssueResponse(xml, 200);

      expect(res.ok).toBe('unknown');
      if (res.ok === 'unknown') {
        expect(res.code).toBe('VENDOR_NUMBER_INVALID');
      }
    });

    it('cancel_success.xml 파싱 시 ok:true를 반환한다', () => {
      const xml = loadFixture('cancel_success.xml');
      const res = parseEpostCancelResponse(xml, 200);
      expect(res).toEqual({ ok: true });
    });

    it('cancel_already_picked.xml 파싱 시 ok:false, code:ALREADY_PICKED_UP을 반환한다', () => {
      const xml = loadFixture('cancel_already_picked.xml');
      const res = parseEpostCancelResponse(xml, 200);
      expect(res.ok).toBe(false);
      if (res.ok === false) {
        expect(res.code).toBe('ALREADY_PICKED_UP');
      }
    });
  });

  describe('fetchFn을 통한 어댑터 통합 및 비밀값 누출 검증', () => {
    it('issue 호출 시 목 fetch를 통해 정상 처리되고 결과 메시지에 비밀값이 없다', async () => {
      const secret = 'SUPER_SECRET_EPOST_KEY_999';
      const req = createEpostReq(secret);

      const mockFetch: typeof fetch = async () => {
        return new Response(loadFixture('success.xml'), { status: 200 });
      };

      const res = await epostIssuer.issue(req, mockFetch);
      expect(res.ok).toBe(true);

      const resString = JSON.stringify(res);
      expect(resString.includes(secret)).toBe(false);
    });

    it('checkContract 호출 시 정상 승인을 확인한다', async () => {
      const req = createEpostReq();
      const mockFetch: typeof fetch = async () => {
        return new Response('<response><resCode>0000</resCode></response>', { status: 200 });
      };

      const res = await epostIssuer.checkContract(req.ctx, mockFetch);
      expect(res.approval).toBe('APPROVED');
    });

    it('lookup 호출 시 정상 송장 조회를 확인한다', async () => {
      const req = createEpostReq();
      const mockFetch: typeof fetch = async () => {
        return new Response(loadFixture('success.xml'), { status: 200 });
      };

      const res = await epostIssuer.lookup('REQ20261010001', req.ctx, mockFetch);
      expect(res.ok).toBe(true);
    });

    it('cancel 호출 시 취소 성공을 확인한다', async () => {
      const req = createEpostReq();
      const mockFetch: typeof fetch = async () => {
        return new Response(loadFixture('cancel_success.xml'), { status: 200 });
      };

      const res = await epostIssuer.cancel('REQ20261010001', req.ctx, mockFetch);
      expect(res).toEqual({ ok: true });
    });
  });
});
