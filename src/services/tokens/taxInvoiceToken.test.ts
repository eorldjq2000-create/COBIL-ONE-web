import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMockFirestore, MockFirestore, MockTransaction, MockQuery } from './tokenTestFirestore';
import {
  checkTaxInvoiceTokenBalance,
  consumeTaxInvoiceTokens,
} from './tokenConsumers';
import { issueInvoice } from '@/lib/finance/taxInvoice/issueFlow/issueService';
import { refreshInvoice } from '@/lib/finance/taxInvoice/issueFlow/refreshService';
import { modifyInvoice } from '@/lib/finance/taxInvoice/issueFlow/modifyService';
import { cancelInvoice } from '@/lib/finance/taxInvoice/issueFlow/cancelService';

if (!(MockTransaction.prototype as any).create) {
  (MockTransaction.prototype as any).create = function (ref: any, data: any) {
    if (this.db._getDoc(ref.path).exists) {
      const err: any = new Error('Document already exists (ALREADY_EXISTS)');
      err.code = 6;
      throw err;
    }
    return this.set(ref, data);
  };
}

if (!(MockQuery.prototype as any).limit) {
  (MockQuery.prototype as any).limit = function () {
    return this;
  };
}

let txQueue = Promise.resolve();
const origRunTx = MockFirestore.prototype.runTransaction;
MockFirestore.prototype.runTransaction = function <T>(updateFn: (t: any) => Promise<T>): Promise<T> {
  const run = () => origRunTx.call(this, updateFn);
  const next = txQueue.then(run, run);
  txQueue = next.catch(() => {}) as Promise<void>;
  return next as Promise<T>;
};

describe('TI-TOKEN-1 & AUDFIXB: 세금계산서 발행 토큰 차감/예약 검증', () => {
  let db: MockFirestore;
  const cc = 'COMP_TAX_TEST';
  const uid = 'user-1';

  function setupCompanyAndInvoice(mockDb: MockFirestore, opts?: { balance?: number; pricingTokens?: number; invId?: string }) {
    const invId = opts?.invId ?? 'inv-101';
    mockDb._setDoc(`Companies/${cc}`, {
      company_code: cc,
      ai_token_balance: opts?.balance ?? 1000,
      document_profile: {
        company_name: '공급사',
        ceo_name: '대표자',
        address: '서울시 강남구 테헤란로 1',
        biz_no: '2208162517',
      },
    });

    if (opts?.pricingTokens !== undefined) {
      mockDb._setDoc('SystemConfig/Pricing', {
        tax_invoice_tokens_per_issue: opts.pricingTokens,
      });
    }

    mockDb._setDoc(`Companies/${cc}/TaxInvoices/${invId}`, {
      type: '매출',
      write_date: '2026-11-04',
      date: '2026-11-04',
      supply_amount: 100000,
      tax_amount: 10000,
      tax_type: 'TAX',
      buyer_snapshot: {
        corp_num: '1018100340',
        corp_name: '구매사',
        ceo_name: '구매대표',
        addr: '서울시 서초구',
      },
    });
  }

  function makeDeps(mockDb: MockFirestore, providerOverrides?: any) {
    return {
      db: mockDb,
      mode: 'mock' as const,
      provider: {
        registIssue: vi.fn().mockResolvedValue({
          ok: true,
          ntsConfirmNum: '20261104-41000000-00000001',
        }),
        getInfo: vi.fn(),
        cancelIssue: vi.fn(),
        ...providerOverrides,
      },
      nowMs: () => 1730700000000,
      todayKst: () => '2026-11-04',
      serverTimestamp: () => new Date(),
      loadHolidays: async () => [],
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    txQueue = Promise.resolve();
    db = createMockFirestore();
  });

  it('1. 정발행 통합 시험: issueInvoice 성공 경로를 지나 토큰이 정확히 1회 차감된다', async () => {
    setupCompanyAndInvoice(db, { balance: 1000 });

    const deps = makeDeps(db);
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    const body: any = await issueInvoice(deps as any, actor as any, {
      invoiceId: 'inv-101',
      key: 'idem-101',
      buyer: null,
      itemName: '상품A',
      confirmDuplicate: false,
    });

    expect(body.success).toBe(true);
    expect(body.issue_state).toBe('ISSUED');

    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(800);

    const txs = db._queryDocs(`Companies/${cc}/CoinTransactions`, []);
    expect(txs).toHaveLength(1);
    expect(txs[0].data().type).toBe('TAX_INVOICE_ISSUE');
    expect(txs[0].data().amount).toBe(-200);
    expect(txs[0].data().status).toBe('COMPLETED');
  });

  it('2. 동시 2건에 잔액 1건분(1건만 통과, 나머지 1건은 INSUFFICIENT_TOKENS 거부)', async () => {
    setupCompanyAndInvoice(db, { balance: 200, invId: 'inv-a' });
    db._setDoc(`Companies/${cc}/TaxInvoices/inv-b`, {
      type: '매출',
      write_date: '2026-11-04',
      date: '2026-11-04',
      supply_amount: 50000,
      tax_amount: 5000,
      tax_type: 'TAX',
      buyer_snapshot: {
        corp_num: '1018100340',
        corp_name: '구매사',
        ceo_name: '구매대표',
        addr: '서울시 서초구',
      },
    });

    const deps = makeDeps(db);
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    const results = await Promise.allSettled([
      issueInvoice(deps as any, actor as any, {
        invoiceId: 'inv-a',
        key: 'idem-a',
        buyer: null,
        itemName: '품목A',
        confirmDuplicate: false,
      }),
      issueInvoice(deps as any, actor as any, {
        invoiceId: 'inv-b',
        key: 'idem-b',
        buyer: null,
        itemName: '품목B',
        confirmDuplicate: false,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(0);
  });

  it('3. 관리자 단가 300: 요금표에 지정된 300토큰 차감 및 부족 시 409 거부', async () => {
    setupCompanyAndInvoice(db, { balance: 1000, pricingTokens: 300 });

    const deps = makeDeps(db);
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    await issueInvoice(deps as any, actor as any, {
      invoiceId: 'inv-101',
      key: 'idem-pricing-300',
      buyer: null,
      itemName: '상품',
      confirmDuplicate: false,
    });

    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(700);

    const txs = db._queryDocs(`Companies/${cc}/CoinTransactions`, []);
    expect(txs).toHaveLength(1);
    expect(txs[0].data().amount).toBe(-300);

    // 잔액 250일 때 300토큰 요구로 거부 확인
    db._setDoc(`Companies/${cc}`, { ...comp, ai_token_balance: 250 });
    db._setDoc(`Companies/${cc}/TaxInvoices/inv-under`, {
      type: '매출',
      write_date: '2026-11-04',
      date: '2026-11-04',
      supply_amount: 100000,
      tax_amount: 10000,
      tax_type: 'TAX',
      buyer_snapshot: {
        corp_num: '1018100340',
        corp_name: '구매사',
        ceo_name: '구매대표',
        addr: '서울시 서초구',
      },
    });

    await expect(
      issueInvoice(deps as any, actor as any, {
        invoiceId: 'inv-under',
        key: 'idem-under',
        buyer: null,
        itemName: '상품',
        confirmDuplicate: false,
      })
    ).rejects.toThrow();

    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(250);
  });

  it('4. 공급자 실패 시 확실한 실패면 예약 토큰이 즉시 환원된다', async () => {
    setupCompanyAndInvoice(db, { balance: 1000 });

    const deps = makeDeps(db, {
      registIssue: vi.fn().mockResolvedValue({
        ok: false,
        code: 'FAIL',
        message: '사업자등록번호 불일치',
      }),
    });
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    await expect(
      issueInvoice(deps as any, actor as any, {
        invoiceId: 'inv-101',
        key: 'idem-fail',
        buyer: null,
        itemName: '상품',
        confirmDuplicate: false,
      })
    ).rejects.toThrow();

    // 토큰 잔액이 1000으로 온전히 환원되어야 함
    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(1000);
  });

  it('5. 공급자 UNKNOWN -> ISSUED: 예약 유지 후 refreshInvoice가 확정한다', async () => {
    setupCompanyAndInvoice(db, { balance: 1000 });

    const deps = makeDeps(db, {
      registIssue: vi.fn().mockResolvedValue({
        ok: 'unknown',
        code: 'NETWORK_TIMEOUT',
        message: '응답 지연',
      }),
      getInfo: vi.fn().mockResolvedValue({
        ok: true,
        state: {
          stateCode: 300,
          ntsStatus: 'WAITING',
          ntsConfirmNum: '20261104-41000000-00000099',
        },
      }),
    });
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    await expect(
      issueInvoice(deps as any, actor as any, {
        invoiceId: 'inv-101',
        key: 'idem-unknown',
        buyer: null,
        itemName: '상품',
        confirmDuplicate: false,
      })
    ).rejects.toThrow();

    // UNKNOWN 시 예약 유지 상태 (잔액은 차감된 800)
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(800);
    const keyDoc = db._getDoc('IdempotencyKeys/tax-inv-inv-101-attempt-1').data();
    expect(keyDoc.status).toBe('TI_RESERVED');

    // refreshInvoice 실행 -> ISSUED 로 확정 전이
    const refreshRes = await refreshInvoice(deps as any, actor as any, cc, 'inv-101');
    expect(refreshRes.issue_state).toBe('ISSUED');

    // 예약 키가 COMPLETED 로 확정되고 잔액은 800 유지
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(800);
    expect(db._getDoc('IdempotencyKeys/tax-inv-inv-101-attempt-1').data().status).toBe('COMPLETED');
  });

  it('6. 공급자 UNKNOWN -> 실패/취소: refreshInvoice가 실패 전이 시 토큰을 환원한다', async () => {
    setupCompanyAndInvoice(db, { balance: 1000 });

    const deps = makeDeps(db, {
      registIssue: vi.fn().mockResolvedValue({
        ok: 'unknown',
        code: 'NETWORK_TIMEOUT',
        message: '응답 지연',
      }),
      getInfo: vi.fn().mockResolvedValue({
        ok: true,
        state: {
          stateCode: 600, // 취소/실패 상태코드
        },
      }),
    });
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    await expect(
      issueInvoice(deps as any, actor as any, {
        invoiceId: 'inv-101',
        key: 'idem-unknown-fail',
        buyer: null,
        itemName: '상품',
        confirmDuplicate: false,
      })
    ).rejects.toThrow();

    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(800);

    // refreshInvoice 실행 -> CANCELED / FAILED 전이
    const refreshRes = await refreshInvoice(deps as any, actor as any, cc, 'inv-101');
    expect(refreshRes.issue_state).toBe('CANCELED');

    // 토큰이 1000으로 환원되어야 함
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(1000);
    expect(db._getDoc('IdempotencyKeys/tax-inv-inv-101-attempt-1').data().status).toBe('REFUNDED');
  });

  it('7. 같은 차수 재호출: 동일 attempt 재호출 시 이중 차감 0회', async () => {
    setupCompanyAndInvoice(db, { balance: 1000 });

    const deps = makeDeps(db);
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    await issueInvoice(deps as any, actor as any, {
      invoiceId: 'inv-101',
      key: 'idem-first',
      buyer: null,
      itemName: '상품',
      confirmDuplicate: false,
    });

    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(800);

    // consume 직접 호출 또는 동일 차수 재시도 시에도 중복 차감 0회
    const secondRes = await consumeTaxInvoiceTokens(db, cc, {
      invoiceId: 'inv-101',
      attempt: 1,
      uid,
      tokens: 200,
    });
    expect(secondRes.ok).toBe(true);
    expect(secondRes.alreadyConsumed).toBe(true);

    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(800);
  });

  it('8. 발행 취소 시 환원 없음 (원가 이미 발생, 잔액 유지 및 추가 차감 0회)', async () => {
    db._setDoc(`Companies/${cc}`, { ai_token_balance: 800 });

    const mockDeps = {
      db,
      mode: 'mock' as const,
      provider: { cancelIssue: vi.fn().mockResolvedValue({ ok: true }) },
      nowMs: () => 1000,
      serverTimestamp: () => new Date(),
    };
    db._setDoc(`Companies/${cc}/TaxInvoices/inv-cancel`, {
      issue_state: 'ISSUED',
      nts_status: 'WAITING',
      provider_env: 'mock',
      mgt_key: 'MGT-1',
      supplier_snapshot: { corp_num: '1234567890' },
    });

    const actor = { cc, uid: 'user-1', userData: {}, branchSwitch: null };
    await cancelInvoice(mockDeps as any, actor as any, {
      invoiceId: 'inv-cancel',
      key: 'idem-cancel',
      memo: '거래 취소',
    });

    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(800);
  });

  it('9. 수정 발행 시에도 토큰 예약 후 성공 시 확정된다', async () => {
    setupCompanyAndInvoice(db, { balance: 1000 });
    db._setDoc(`Companies/${cc}/TaxInvoices/inv-org`, {
      type: '매출',
      issue_type: 'NORMAL',
      issue_state: 'ISSUED',
      provider_env: 'mock',
      nts_confirm_no: '202611044100000000000001',
      date: '2026-11-04',
      write_date: '2026-11-04',
      supply_amount: 100000,
      tax_amount: 10000,
      buyer_snapshot: {
        corp_num: '1018100340',
        corp_name: '구매사',
        ceo_name: '구매대표',
        addr: '서울시 서초구',
      },
    });

    const deps = makeDeps(db);
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    const modResult: any = await modifyInvoice(deps as any, actor as any, {
      invoiceId: 'inv-org',
      key: 'idem-mod-1',
      reason: 2, // 공급가액 변동
      input: {
        change_supply: 20000,
        change_date: '2026-11-04',
      },
    });

    expect(modResult.success).toBe(true);
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(800);
  });

  it('10. 수정 발행 2장(사유 1) 성공 시 문서 수만큼 토큰 차감 (2장 = 400토큰 차감)', async () => {
    setupCompanyAndInvoice(db, { balance: 1000 });
    db._setDoc(`Companies/${cc}/TaxInvoices/inv-org-2`, {
      type: '매출',
      issue_type: 'NORMAL',
      issue_state: 'ISSUED',
      provider_env: 'mock',
      nts_confirm_no: '20261104-41000000-00000001',
      date: '2026-11-04',
      write_date: '2026-11-04',
      supply_amount: 100000,
      tax_amount: 10000,
      buyer_snapshot: {
        corp_num: '1018100340',
        corp_name: '구매사',
        ceo_name: '구매대표',
        addr: '서울시 서초구',
      },
    });

    const deps = makeDeps(db);
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    const modResult: any = await modifyInvoice(deps as any, actor as any, {
      invoiceId: 'inv-org-2',
      key: 'idem-mod-reason1',
      reason: 1, // 기재사항 착오정정 (2장 생성)
      input: {
        corrected_supply: 120000,
        corrected_tax: 12000,
      },
    });

    expect(modResult.success).toBe(true);
    expect(modResult.documents).toHaveLength(2);
    // 2건 각 200토큰씩 차감되어 1000 -> 600
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(600);
  });
});
