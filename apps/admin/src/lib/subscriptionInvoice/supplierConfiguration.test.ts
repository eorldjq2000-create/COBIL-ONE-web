import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as client from './popbillClient';
import { getPopbillSessionToken } from './popbillAuth';
import { issueRefundAmendmentInvoice, issueSubscriptionInvoice, retrySubscriptionInvoice } from './service';

vi.mock('@/lib/firebase-admin', () => ({ adminDb: {} }));
vi.mock('./popbillAuth', () => ({ getPopbillSessionToken: vi.fn().mockResolvedValue('test-session') }));

const supplier = {
  corp_num: '9876543210', corp_name: '납품사', ceo_name: '공급대표',
  addr: '시험용 사업장', email: 'supplier@example.test',
};
const env = { BILLING_SUPPLIER_INFO: JSON.stringify(supplier), BILLING_SUBSCRIPTION_ITEM_NAME: '납품사 월 이용료' };
const supplierFields = {
  supplier_corp_num: supplier.corp_num, supplier_corp_name: supplier.corp_name,
  supplier_ceo_name: supplier.ceo_name, supplier_addr: supplier.addr, supplier_email: supplier.email,
};

function createDb() {
  const docs: Record<string, Record<string, unknown>> = {
    'payments/pay': { company_code: 'C1', amount: 55000, status: 'PAID' },
    'Companies/C1': { business_number: '1234567890', company_name: '구매사', ceo_name: '구매대표' },
    'SubscriptionInvoices/original': {
      invoice_id: 'original', payment_id: 'original', status: 'ISSUED', amount: 55000,
      nts_confirm_no: '202611090000000000000001', buyer_corp_num: '1234567890',
      ...supplierFields,
    },
  };
  const set = vi.fn(async (path: string, data: Record<string, unknown>) => { docs[path] = data; });
  const db = {
    collection: (col: string) => ({ doc: (id: string) => ({
      get: async () => ({ exists: `${col}/${id}` in docs, data: () => docs[`${col}/${id}`] }),
      set: (data: Record<string, unknown>) => set(`${col}/${id}`, data),
    }) }),
  };
  return { db, docs, set };
}

describe('공급자 설정으로 구독 세금계산서 발행', () => {
  beforeEach(() => {
    vi.spyOn(client, 'getPopbillConfigStatus').mockResolvedValue({
      configured: true,
      credentials: { link_id: 'test-only', secret_key: 'test-only', mode: 'live' },
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('일반 발행의 공급자와 저장 문서가 납품사 설정을 따른다', async () => {
    const { db, docs } = createDb();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ code: 1 })));
    const res = await issueSubscriptionInvoice('pay', {}, { db, env, fetcher });
    expect(res.ok).toBe(true);
    expect(docs['SubscriptionInvoices/pay']).toMatchObject(supplierFields);
    expect(JSON.parse(fetcher.mock.calls[0][1]!.body as string)).toMatchObject({
      invoicerCorpNum: supplier.corp_num, invoicerCorpName: supplier.corp_name,
      invoicerCEOName: supplier.ceo_name, invoicerAddr: supplier.addr, invoicerEmail: supplier.email,
      detailList: [{ serialNum: 1, itemName: '납품사 월 이용료', supplyCost: '50000', tax: '5000' }],
    });
  });

  it('환불 수정발행도 납품사 설정과 기존 환불 금액을 사용한다', async () => {
    const { db, docs } = createDb();
    docs['SubscriptionInvoices/original'].supplier_corp_name = '원문서의 이전 상호';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ code: 1 })));
    const res = await issueRefundAmendmentInvoice('original', { refund_amount: 3300 }, { db, env, fetcher });
    expect(res.ok).toBe(true);
    const body = JSON.parse(fetcher.mock.calls[0][1]!.body as string);
    expect(body).toMatchObject({ invoicerCorpNum: supplier.corp_num, totalAmount: '-3300', modifyCode: 2 });
    expect(docs['SubscriptionInvoices/original_refund']).toMatchObject({ ...supplierFields, amount: -3300 });
  });

  it.each(['NORMAL', 'MODIFY'])('재시도 조회와 확정 저장도 같은 공급자 설정을 사용한다: %s', async (type) => {
    const { db, docs } = createDb();
    const id = type === 'NORMAL' ? 'pay' : 'original_refund';
    docs[`SubscriptionInvoices/${id}`] = {
      payment_id: type === 'NORMAL' ? 'pay' : 'original', status: 'PENDING',
      issue_type: type, amount: type === 'NORMAL' ? 55000 : -3300, issue_attempt: 1,
      supplier_corp_name: '이전 상호',
    };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ stateCode: 300 })));
    const res = await retrySubscriptionInvoice(id, 'ADMIN', { db, env, fetcher });
    expect(res).toMatchObject({ ok: true, status: 'ISSUED' });
    expect(getPopbillSessionToken).toHaveBeenLastCalledWith(expect.objectContaining({ corpNum: supplier.corp_num }));
    expect(fetcher).toHaveBeenCalledOnce();
    expect(docs[`SubscriptionInvoices/${id}`]).toMatchObject(supplierFields);
  });

  it.each(['', '   ', 'null', '{}', '[]', 'invalid-json'])('빈 공급자 설정 #%#은 신규·환불·재시도 모두 400, 외부 호출·쓰기 0', async (raw) => {
    const { db, docs, set } = createDb();
    docs['SubscriptionInvoices/pay'] = { payment_id: 'pay', status: 'PENDING', issue_attempt: 1 };
    docs['SubscriptionInvoices/original_refund'] = {
      payment_id: 'original', status: 'FAILED', issue_type: 'MODIFY', amount: -3300,
    };
    const fetcher = vi.fn<typeof fetch>();
    const deps = { db, env: { BILLING_SUPPLIER_INFO: raw }, fetcher };
    for (const result of [
      await issueSubscriptionInvoice('pay', {}, deps),
      await issueRefundAmendmentInvoice('original', { refund_amount: 3300 }, deps),
      await retrySubscriptionInvoice('pay', 'ADMIN', deps),
      await retrySubscriptionInvoice('original_refund', 'ADMIN', deps),
    ]) {
      expect(result).toMatchObject({ ok: false, code: 'SUPPLIER_NOT_CONFIGURED', httpStatus: 400 });
    }
    expect(fetcher).not.toHaveBeenCalled();
    expect(client.getPopbillConfigStatus).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });

  it('설정이 없어도 이미 발행된 건은 재발행 없이 기존 멱등 응답을 유지한다', async () => {
    const { db, set } = createDb();
    const fetcher = vi.fn<typeof fetch>();
    const res = await issueSubscriptionInvoice('original', {}, { db: {
      ...db, collection: (col: string) => col === 'payments'
        ? { doc: () => ({ get: async () => ({ exists: true, data: () => ({ status: 'PAID' }) }) }) }
        : db.collection(col),
    }, env: { BILLING_SUPPLIER_INFO: '' }, fetcher });
    expect(res).toMatchObject({ ok: true, status: 'ISSUED', message: 'Already issued' });
    expect(fetcher).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });
});
