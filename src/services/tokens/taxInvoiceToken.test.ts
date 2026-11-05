import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMockFirestore, MockFirestore } from './tokenTestFirestore';
import { issueInvoice } from '@/lib/finance/taxInvoice/issueFlow/issueService';

describe('TI-TOKEN-1: 세금계산서 정발행 토큰 차감/예약 검증', () => {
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
});
