import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  issueSubscriptionInvoice,
  issueRefundAmendmentInvoice,
  retrySubscriptionInvoice,
} from './service';
import { getSubscriptionMgtKey, getKstDateString } from './calculation';
import * as popbillClient from './popbillClient';

function createMockDb(initialData: Record<string, Record<string, any>> = {}) {
  const store = new Map<string, Map<string, any>>();
  for (const [col, docs] of Object.entries(initialData)) {
    const colMap = new Map<string, any>();
    for (const [id, data] of Object.entries(docs)) {
      colMap.set(id, JSON.parse(JSON.stringify(data)));
    }
    store.set(col, colMap);
  }

  return {
    _store: store,
    collection(name: string) {
      if (!store.has(name)) store.set(name, new Map());
      const colMap = store.get(name)!;

      return {
        doc(id: string) {
          return {
            async get() {
              const exists = colMap.has(id);
              return {
                exists,
                data: () => (exists ? JSON.parse(JSON.stringify(colMap.get(id))) : undefined),
              };
            },
            async set(data: any, options?: { merge?: boolean }) {
              if (options?.merge && colMap.has(id)) {
                const prev = colMap.get(id);
                colMap.set(id, { ...prev, ...data });
              } else {
                colMap.set(id, JSON.parse(JSON.stringify(data)));
              }
            },
          };
        },
      };
    },
  };
}

describe('subscriptionInvoice idempotency and Popbill spec tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('1. ISSUED 상태의 건 retry 시 409 및 ALREADY_ISSUED 반환', async () => {
    const db = createMockDb({
      payments: {
        pay_issued: { company_code: 'COMP_1', amount: 55000, status: 'success' },
      },
      SubscriptionInvoices: {
        pay_issued: {
          invoice_id: 'pay_issued',
          payment_id: 'pay_issued',
          status: 'ISSUED',
          amount: 55000,
          issue_attempt: 1,
        },
      },
    });

    const res = await retrySubscriptionInvoice('pay_issued', 'ADMIN', { db });
    expect(res.ok).toBe(false);
    expect(res.status).toBe('ISSUED');
    expect(res.code).toBe('ALREADY_ISSUED');
    expect(res.httpStatus).toBe(409);
  });

  it('2. 환불 또는 취소된 결제 건은 세금계산서 발행 거부', async () => {
    const db = createMockDb({
      payments: {
        pay_refunded: { company_code: 'COMP_1', amount: 55000, status: 'refunded' },
        pay_refund_pending: { company_code: 'COMP_1', amount: 55000, status: 'success', refund_state: 'PG_REQUESTED' },
      },
    });

    const res1 = await issueSubscriptionInvoice('pay_refunded', {}, { db });
    expect(res1.ok).toBe(false);
    expect(res1.code).toBe('PAYMENT_REFUNDED');

    const res2 = await issueSubscriptionInvoice('pay_refund_pending', {}, { db });
    expect(res2.ok).toBe(false);
    expect(res2.code).toBe('PAYMENT_REFUNDED');
  });

  it('3. 관리번호(mgt_key)는 attempt 와 무관하게 결제 ID 로 결정적 생성', () => {
    const key1 = getSubscriptionMgtKey('pay_1234567890', 1);
    const key2 = getSubscriptionMgtKey('pay_1234567890', 2);
    expect(key1).toBe(key2);
    expect(key1).toBe('SUB-pay_1234567890');

    const modKey1 = getSubscriptionMgtKey('pay_1234567890', 1, 'MODIFY');
    const modKey2 = getSubscriptionMgtKey('pay_1234567890', 2, 'MODIFY');
    expect(modKey1).toBe(modKey2);
    expect(modKey1).toBe('MOD-pay_1234567890');
  });

  it('4. 작성일은 UTC 가 아닌 한국 표준시(KST) 기준 날짜', () => {
    // 2026-11-04 16:00:00 UTC = 2026-11-05 01:00:00 KST
    const dateUtc = new Date('2026-11-04T16:00:00Z');
    const kstStr = getKstDateString(dateUtc);
    expect(kstStr).toBe('20261105');
  });

  it('5. 재시도 2회에 공급자 발행 호출 1회 (결과 불명은 조회로 확정)', async () => {
    const db = createMockDb({
      payments: {
        pay_retry_flow: {
          company_code: 'COMP_1',
          amount: 55000,
          status: 'success',
        },
      },
      Companies: {
        COMP_1: {
          company_name: '테스트회사',
          business_number: '123-45-67890',
          ceo_name: '대표자',
        },
      },
      system_config: {
        global_apis: {
          popbill_id: 'test_link',
          popbill_auth_key_enc: 'dummy_enc',
          popbill_mode: 'test',
        },
      },
    });

    let issueCallCount = 0;
    let infoCallCount = 0;

    vi.spyOn(popbillClient, 'getPopbillConfigStatus').mockResolvedValue({
      configured: true,
      credentials: { link_id: 'test_link', secret_key: 'dGVzdF9zZWNyZXQ=', mode: 'live' },
    });

    // 1회차: 발행 요청 호출 시 네트워크 오류 발생하여 PENDING 기록
    vi.spyOn(popbillClient, 'requestPopbillIssue').mockImplementation(async () => {
      issueCallCount++;
      return { ok: false, code: 'POPBILL_NETWORK_ERROR', message: '통신 타임아웃' };
    });

    // 2회차 재시도 직전 Popbill 조회 모의: Popbill 에는 이미 발행(300)되어 있음!
    vi.spyOn(popbillClient, 'getPopbillInvoiceInfo').mockImplementation(async () => {
      infoCallCount++;
      return { ok: true, stateCode: 300, ntsConfirmNum: '20261105-41000000-99999999' };
    });

    // 시도 1: 발행 실패(네트워크 오류) -> PENDING 저장
    const res1 = await issueSubscriptionInvoice('pay_retry_flow', {}, { db });
    expect(res1.ok).toBe(false);
    expect(res1.status).toBe('PENDING');
    expect(issueCallCount).toBe(1);

    // 시도 2: 재시도 호출 -> 조회를 통해 기발행(300) 확인 후 ISSUED 확정!
    const res2 = await issueSubscriptionInvoice('pay_retry_flow', {}, { db });
    expect(res2.ok).toBe(true);
    expect(res2.status).toBe('ISSUED');
    expect(res2.invoice?.nts_confirm_no).toBe('20261105-41000000-99999999');

    // 핵심 단언: 2회 시도 중 공급자 발행 호출은 정확히 1회만 실행됨!
    expect(issueCallCount).toBe(1);
    expect(infoCallCount).toBe(1);
  });

  it('6. 환불 수정발행 시 환불 금액이 원 결제 금액을 초과하면 거부', async () => {
    const db = createMockDb({
      SubscriptionInvoices: {
        pay_orig: {
          invoice_id: 'pay_orig',
          payment_id: 'pay_orig',
          status: 'ISSUED',
          amount: 55000,
          nts_confirm_no: '20261105-41000000-11112222',
        },
      },
    });

    const res = await issueRefundAmendmentInvoice('pay_orig', { refund_amount: 60000 }, { db });
    expect(res.ok).toBe(false);
    expect(res.code).toBe('INVALID_REFUND_AMOUNT');
  });

  it('7. 환불 수정발행 시 원본 승인번호 누락 시 거부', async () => {
    const db = createMockDb({
      SubscriptionInvoices: {
        pay_no_nts: {
          invoice_id: 'pay_no_nts',
          payment_id: 'pay_no_nts',
          status: 'ISSUED',
          amount: 55000,
          // nts_confirm_no 누락
        },
      },
    });

    const res = await issueRefundAmendmentInvoice('pay_no_nts', {}, { db });
    expect(res.ok).toBe(false);
    expect(res.code).toBe('MISSING_ORIGINAL_CONFIRM_NO');
  });

  it('8. 환불 수정발행 성공 시 원승인번호 전달 및 저장', async () => {
    const db = createMockDb({
      SubscriptionInvoices: {
        pay_orig_ok: {
          invoice_id: 'pay_orig_ok',
          payment_id: 'pay_orig_ok',
          status: 'ISSUED',
          amount: 55000,
          nts_confirm_no: '20261105-41000000-11112222',
          company_code: 'COMP_1',
          buyer_corp_num: '1234567890',
        },
      },
    });

    vi.spyOn(popbillClient, 'getPopbillConfigStatus').mockResolvedValue({
      configured: true,
      credentials: { link_id: 'test_link', secret_key: 'dGVzdF9zZWNyZXQ=', mode: 'live' },
    });

    let capturedPayload: any = null;
    vi.spyOn(popbillClient, 'requestPopbillIssue').mockImplementation(async (payload) => {
      capturedPayload = payload;
      return { ok: true, code: 'SUCCESS', nts_confirm_no: '20261105-41000000-33334444' };
    });

    const res = await issueRefundAmendmentInvoice('pay_orig_ok', { refund_amount: 55000 }, { db });
    expect(res.ok).toBe(true);
    expect(res.status).toBe('ISSUED');
    expect(capturedPayload.org_nts_confirm_no).toBe('20261105-41000000-11112222');
    expect(capturedPayload.issue_type).toBe('MODIFY');
    expect(res.invoice?.org_nts_confirm_no).toBe('20261105-41000000-11112222');
    expect(res.invoice?.nts_confirm_no).toBe('20261105-41000000-33334444');
  });
});
