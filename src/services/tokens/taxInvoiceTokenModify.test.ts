import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMockFirestore, MockFirestore } from './tokenTestFirestore';
import { modifyInvoice } from '@/lib/finance/taxInvoice/issueFlow/modifyService';
import { cancelInvoice } from '@/lib/finance/taxInvoice/issueFlow/cancelService';

describe('TI-TOKEN-1: 세금계산서 취소 및 수정발행 토큰 차감 검증', () => {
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
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(600);
  });
});
