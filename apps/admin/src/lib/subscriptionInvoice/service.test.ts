import { describe, it, expect, vi } from 'vitest';
import { encryptSecret } from '@/lib/taxCrypto';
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
});
