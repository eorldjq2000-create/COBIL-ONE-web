import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMockFirestore, MockFirestore } from './tokenTestFirestore';
import { issueInvoice } from '@/lib/finance/taxInvoice/issueFlow/issueService';
import { refreshInvoice } from '@/lib/finance/taxInvoice/issueFlow/refreshService';

describe('TI-TOKEN-1: 세금계산서 UNKNOWN/재시도 생명주기 검증', () => {
  let db: MockFirestore;
  const cc = 'COMP_TAX_TEST';
  const uid = 'user-1';

  function setupCompanyAndInvoice(mockDb: MockFirestore, opts?: { balance?: number; invId?: string }) {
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

    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(800);
    const keyDoc = db._getDoc('IdempotencyKeys/tax-inv-inv-101-attempt-1').data();
    expect(keyDoc.status).toBe('TI_RESERVED');

    const refreshRes = await refreshInvoice(deps as any, actor as any, cc, 'inv-101');
    expect(refreshRes.issue_state).toBe('ISSUED');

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
          stateCode: 600,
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

    const refreshRes = await refreshInvoice(deps as any, actor as any, cc, 'inv-101');
    expect(refreshRes.issue_state).toBe('CANCELED');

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

    const secondRes = await issueInvoice(deps as any, actor as any, {
      invoiceId: 'inv-101',
      key: 'idem-first',
      buyer: null,
      itemName: '상품',
      confirmDuplicate: false,
    });
    expect(secondRes).toBeDefined();

    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(800);
  });
});
