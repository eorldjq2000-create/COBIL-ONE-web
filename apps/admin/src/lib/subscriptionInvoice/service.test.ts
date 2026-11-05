import { describe, it, expect, vi } from 'vitest';
import { encryptSecret } from '@/lib/taxCrypto';
import { getKstDateString } from './calculation';
import {
  issueSubscriptionInvoice,
  issueRefundAmendmentInvoice,
  retrySubscriptionInvoice,
} from './service';

function checkNoUndefined(obj: any, path = ''): void {
  if (obj === undefined) throw new Error(`Firestore does not accept undefined at ${path || 'root'}`);
  if (obj && typeof obj === 'object' && !(obj instanceof Date)) {
    for (const [k, v] of Object.entries(obj)) {
      checkNoUndefined(v, path ? `${path}.${k}` : k);
    }
  }
}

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
              checkNoUndefined(data);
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

describe('subscriptionInvoice service', () => {
  it('결제 건이 없으면 PAYMENT_NOT_FOUND 반환', async () => {
    const db = createMockDb();
    const res = await issueSubscriptionInvoice('pay_nonexistent', {}, { db });
    expect(res.ok).toBe(false);
    expect(res.code).toBe('PAYMENT_NOT_FOUND');
  });

  it('이미 발행 완료(ISSUED) 건은 재발행하지 않고 멱등 반환', async () => {
    const db = createMockDb({
      payments: {
        pay_1: { company_code: 'COMP_A', amount: 55000, status: 'PAID' },
      },
      SubscriptionInvoices: {
        pay_1: { invoice_id: 'pay_1', status: 'ISSUED', amount: 55000 },
      },
    });

    const res = await issueSubscriptionInvoice('pay_1', {}, { db });
    expect(res.ok).toBe(true);
    expect(res.status).toBe('ISSUED');
    expect(res.message).toBe('Already issued');
  });

  it('고객사 사업자번호가 없으면 BLOCKED_NO_BIZINFO 상태로 저장', async () => {
    const db = createMockDb({
      payments: {
        pay_nobiz: { company_code: 'COMP_NO_BIZ', amount: 55000, status: 'PAID' },
      },
      Companies: {
        COMP_NO_BIZ: { company_name: '무사업자회사' },
      },
    });

    const res = await issueSubscriptionInvoice('pay_nobiz', {}, { db });
    expect(res.ok).toBe(false);
    expect(res.status).toBe('BLOCKED_NO_BIZINFO');

    const saved = db._store.get('SubscriptionInvoices')?.get('pay_nobiz');
    expect(saved.status).toBe('BLOCKED_NO_BIZINFO');
    expect(saved.supply).toBe(50000);
    expect(saved.vat).toBe(5000);
  });

  it('팝빌 키가 설정되지 않았으면 PROVIDER_NOT_CONFIGURED 대기 목록 처리 (가짜발행 금지)', async () => {
    const db = createMockDb({
      payments: {
        pay_unconf: { company_code: 'COMP_VALID', amount: 55000, status: 'PAID' },
      },
      Companies: {
        COMP_VALID: {
          company_name: '정상회사',
          business_number: '123-45-67890',
          ceo_name: '홍길동',
        },
      },
      system_config: {
        global_apis: {}, // 팝빌 키 미설정
      },
    });

    const res = await issueSubscriptionInvoice('pay_unconf', {}, { db });
    expect(res.ok).toBe(false);
    expect(res.status).toBe('PROVIDER_NOT_CONFIGURED');

    const saved = db._store.get('SubscriptionInvoices')?.get('pay_unconf');
    expect(saved.status).toBe('PROVIDER_NOT_CONFIGURED');
  });

  it('환불 수정발행 시 원본이 없거나 미발행 상태면 에러 반환', async () => {
    const db = createMockDb();
    const res = await issueRefundAmendmentInvoice('pay_orig_missing', {}, { db });
    expect(res.ok).toBe(false);
    expect(res.code).toBe('ORIGINAL_NOT_FOUND');
  });

  it('환불 수정발행 이미 완료 시 결정적 ID(_refund) 멱등 반환', async () => {
    const db = createMockDb({
      SubscriptionInvoices: {
        pay_orig: { invoice_id: 'pay_orig', status: 'ISSUED', amount: 55000, company_code: 'C1' },
        pay_orig_refund: { invoice_id: 'pay_orig_refund', status: 'ISSUED', amount: -55000 },
      },
    });

    const res = await issueRefundAmendmentInvoice('pay_orig', {}, { db });
    expect(res.ok).toBe(true);
    expect(res.status).toBe('ISSUED');
    expect(res.invoice_id).toBe('pay_orig_refund');
  });

  it('retrySubscriptionInvoice 호출 시 재시도 수행', async () => {
    const db = createMockDb({
      payments: {
        pay_retry: { company_code: 'C1', amount: 55000, status: 'PAID' },
      },
      Companies: {
        C1: { company_name: 'C1', business_number: '123-45-67890' },
      },
      SubscriptionInvoices: {
        pay_retry: { invoice_id: 'pay_retry', payment_id: 'pay_retry', status: 'PROVIDER_NOT_CONFIGURED' },
      },
      system_config: {
        global_apis: {},
      },
    });

    const res = await retrySubscriptionInvoice('pay_retry', 'ADMIN', { db });
    expect(res.status).toBe('PROVIDER_NOT_CONFIGURED');
  });

  it('팝빌 실패 시 nts_confirm_no 등 undefined 필드가 set에 전달되지 않아야 한다', async () => {
    const db = createMockDb({
      payments: {
        pay_undef: { company_code: 'C_UNDEF', amount: 55000, status: 'PAID' },
      },
      Companies: {
        C_UNDEF: { company_name: '테스트사', business_number: '123-45-67890' },
      },
      system_config: {
        global_apis: {
          popbill_id: 'test_link',
          popbill_auth_key_enc: 'dummy_enc',
          popbill_mode: 'test',
        },
      },
    });

    // 팝빌 키 복호화 에러 또는 실패 응답 모의
    const res = await issueSubscriptionInvoice('pay_undef', {}, { db });
    // nts_confirm_no 가 undefined 면 checkNoUndefined 에서 에러 throw 되어 테스트 실패함
    expect(res).toBeDefined();
  });

  it('수정발행 재시도 시 팝빌 조회를 통해 기발행(300)되어 있으면 ISSUED로 확정한다', async () => {
    const testEnv = {
      POPBILL_KEY_ENCRYPTION_VERSION: '1',
      POPBILL_KEY_ENCRYPTION_SECRET: '01234567890123456789012345678901',
    };
    const validEnc = encryptSecret('test_secret_key', testEnv);

    const db = createMockDb({
      payments: {
        pay_orig: { company_code: 'COMP_A', amount: 55000, status: 'PAID' },
      },
      SubscriptionInvoices: {
        pay_orig: {
          invoice_id: 'pay_orig',
          status: 'ISSUED',
          amount: 55000,
          nts_confirm_no: '20261105-ORIG-0001',
          buyer_corp_num: '1234567890',
        },
        pay_orig_refund: {
          invoice_id: 'pay_orig_refund',
          status: 'FAILED',
          issue_attempt: 1,
          amount: -55000,
          org_nts_confirm_no: '20261105-ORIG-0001',
        },
      },
      system_config: {
        global_apis: {
          popbill_id: 'test_link',
          popbill_auth_key_enc: validEnc,
          popbill_mode: 'test',
        },
      },
    });

    const mockFetcher = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/Token')) {
        return {
          status: 200,
          text: async () => JSON.stringify({ session_token: 'TOK', expiration: new Date(Date.now() + 600000).toISOString() }),
        };
      }
      if (url.includes('/Taxinvoice/SELL/')) {
        return {
          status: 200,
          text: async () => JSON.stringify({
            stateCode: 300,
            ntsConfirmNum: '20261105-REFUND-0001',
            message: '발행 완료 상태',
          }),
        };
      }
      throw new Error(`Unexpected request to ${url} - should not attempt new issue`);
    });

    const res = await issueRefundAmendmentInvoice('pay_orig', {}, { db, env: testEnv, fetcher: mockFetcher as any });
    expect(res.ok).toBe(true);
    expect(res.status).toBe('ISSUED');
    const saved = db._store.get('SubscriptionInvoices')?.get('pay_orig_refund');
    expect(saved.status).toBe('ISSUED');
    expect(saved.nts_confirm_no).toBe('20261105-REFUND-0001');
  });

  it('AUDFIXB 5: 실패한 3,000원 수정발행 재시도가 원금 전액이 아닌 저장된 amount 및 modify_code로 나간다', async () => {
    let capturedBody: any = null;
    const testEnv = {
      POPBILL_KEY_ENCRYPTION_VERSION: '1',
      POPBILL_KEY_ENCRYPTION_SECRET: '01234567890123456789012345678901',
    };
    const validEnc = encryptSecret('test_secret_key', testEnv);

    const db = createMockDb({
      payments: {
        pay_retry_partial: { company_code: 'COMP_A', amount: 55000, status: 'PAID' },
      },
      SubscriptionInvoices: {
        pay_retry_partial: {
          invoice_id: 'pay_retry_partial',
          status: 'ISSUED',
          amount: 55000,
          nts_confirm_no: '20261105-ORIG-0001',
          buyer_corp_num: '1234567890',
        },
        pay_retry_partial_refund: {
          invoice_id: 'pay_retry_partial_refund',
          payment_id: 'pay_retry_partial',
          status: 'FAILED',
          issue_type: 'MODIFY',
          modify_code: 2,
          amount: -3300,
          issue_attempt: 1,
          org_nts_confirm_no: '20261105-ORIG-0001',
        },
      },
      system_config: {
        global_apis: {
          popbill_id: 'test_link',
          popbill_auth_key_enc: validEnc,
          popbill_mode: 'test',
        },
      },
    });

    const mockFetcher = vi.fn().mockImplementation(async (url: string, init?: any) => {
      if (url.includes('/Token')) {
        return {
          status: 200,
          text: async () => JSON.stringify({ session_token: 'TOK', expiration: new Date(Date.now() + 600000).toISOString() }),
        };
      }
      if (url.includes('/Taxinvoice/SELL/')) {
        return { status: 404, text: async () => JSON.stringify({ code: -11000005, message: '등록되지 않음' }) };
      }
      if (init?.headers?.['X-HTTP-Method-Override'] === 'ISSUE') {
        capturedBody = JSON.parse(init.body);
        return {
          status: 200,
          text: async () => JSON.stringify({ code: 1, message: '발행 성공', confirmNum: '20261105-PARTIAL-0001' }),
        };
      }
      throw new Error(`Unexpected request to ${url}`);
    });

    const res = await retrySubscriptionInvoice('pay_retry_partial_refund', 'ADMIN', { db, env: testEnv, fetcher: mockFetcher as any });
    expect(res.ok).toBe(true);
    expect(capturedBody).toBeDefined();
    // 3,300원(공급가 3,000 + 부가세 300)이어야 하며 원금 55,000원이 아니어야 함
    expect(Math.abs(capturedBody.totalAmount)).toBe(3300);
    expect(capturedBody.modifyCode).toBe(2);
  });

  it('AUDFIXB 5: 2차 부분환불은 스킵되지 않고 차수 포함 관리번호로 발행되며, 누적 초과 시 거부한다', async () => {
    let capturedMgtKey = '';
    const testEnv = {
      POPBILL_KEY_ENCRYPTION_VERSION: '1',
      POPBILL_KEY_ENCRYPTION_SECRET: '01234567890123456789012345678901',
    };
    const validEnc = encryptSecret('test_secret_key', testEnv);

    const db = createMockDb({
      payments: {
        pay_multi_refund: { company_code: 'COMP_A', amount: 10000, status: 'PAID' },
      },
      SubscriptionInvoices: {
        pay_multi_refund: {
          invoice_id: 'pay_multi_refund',
          status: 'ISSUED',
          amount: 10000,
          nts_confirm_no: '20261105-ORIG-0001',
          buyer_corp_num: '1234567890',
        },
        pay_multi_refund_refund: {
          invoice_id: 'pay_multi_refund_refund',
          payment_id: 'pay_multi_refund',
          status: 'ISSUED',
          issue_type: 'MODIFY',
          modify_code: 2,
          amount: -3000,
          org_nts_confirm_no: '20261105-ORIG-0001',
        },
      },
      system_config: {
        global_apis: {
          popbill_id: 'test_link',
          popbill_auth_key_enc: validEnc,
          popbill_mode: 'test',
        },
      },
    });

    const mockFetcher = vi.fn().mockImplementation(async (url: string, init?: any) => {
      if (url.includes('/Token')) {
        return {
          status: 200,
          text: async () => JSON.stringify({ session_token: 'TOK', expiration: new Date(Date.now() + 600000).toISOString() }),
        };
      }
      if (init?.headers?.['X-HTTP-Method-Override'] === 'ISSUE') {
        const body = JSON.parse(init.body);
        capturedMgtKey = body.invoicerMgtKey;
        return {
          status: 200,
          text: async () => JSON.stringify({ code: 1, message: '2차 발행 성공', confirmNum: '20261105-PARTIAL-0002' }),
        };
      }
      return { status: 404, text: async () => JSON.stringify({ code: -11000005, message: '미등록' }) };
    });

    // 2차 4,000원 부분환불 시도 (누적 3,000 + 4,000 = 7,000 <= 10,000 이므로 성공해야 함)
    const res2 = await issueRefundAmendmentInvoice('pay_multi_refund', { refund_amount: 4000 }, { db, env: testEnv, fetcher: mockFetcher as any });
    expect(res2.ok).toBe(true);
    expect(res2.status).toBe('ISSUED');
    expect(capturedMgtKey).toContain('-2'); // 차수 포함

    // 3차 4,000원 부분환불 시도 (누적 3,000 + 4,000 + 4,000 = 11,000 > 10,000 이므로 거부되어야 함)
    const res3 = await issueRefundAmendmentInvoice('pay_multi_refund', { refund_amount: 4000 }, { db, env: testEnv, fetcher: mockFetcher as any });
    expect(res3.ok).toBe(false);
    expect(res3.code).toBe('INVALID_REFUND_AMOUNT');
  });

  it('AUDFIXB 6: 전액환불 수정발행 시 사유는 4(계약해제)여야 하며 작성일은 해제일(당일 KST)이다', async () => {
    let capturedBody: any = null;
    const testEnv = {
      POPBILL_KEY_ENCRYPTION_VERSION: '1',
      POPBILL_KEY_ENCRYPTION_SECRET: '01234567890123456789012345678901',
    };
    const validEnc = encryptSecret('test_secret_key', testEnv);

    const db = createMockDb({
      payments: {
        pay_full_refund: { company_code: 'COMP_A', amount: 55000, status: 'PAID' },
      },
      SubscriptionInvoices: {
        pay_full_refund: {
          invoice_id: 'pay_full_refund',
          status: 'ISSUED',
          amount: 55000,
          nts_confirm_no: '20261105-ORIG-0001',
          buyer_corp_num: '1234567890',
        },
      },
      system_config: {
        global_apis: {
          popbill_id: 'test_link',
          popbill_auth_key_enc: validEnc,
          popbill_mode: 'test',
        },
      },
    });

    const mockFetcher = vi.fn().mockImplementation(async (url: string, init?: any) => {
      if (url.includes('/Token')) {
        return {
          status: 200,
          text: async () => JSON.stringify({ session_token: 'TOK', expiration: new Date(Date.now() + 600000).toISOString() }),
        };
      }
      if (init?.headers?.['X-HTTP-Method-Override'] === 'ISSUE') {
        capturedBody = JSON.parse(init.body);
        return {
          status: 200,
          text: async () => JSON.stringify({ code: 1, message: '전액환불 발행 성공', confirmNum: '20261105-FULL-0001' }),
        };
      }
      return { status: 404, text: async () => JSON.stringify({ code: -11000005, message: '미등록' }) };
    });

    // refund_amount 지정 없이 전액환불
    const res = await issueRefundAmendmentInvoice('pay_full_refund', {}, { db, env: testEnv, fetcher: mockFetcher as any });
    expect(res.ok).toBe(true);
    expect(capturedBody).toBeDefined();
    expect(capturedBody.modifyCode).toBe(4); // 사유 4(계약해제)
    expect(capturedBody.writeDate).toBe(getKstDateString()); // 해제일 KST
  });
});
