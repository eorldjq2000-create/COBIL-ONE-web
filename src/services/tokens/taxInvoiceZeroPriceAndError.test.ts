import { describe, it, expect, beforeEach } from 'vitest';
import { createMockFirestore, MockFirestore } from './tokenTestFirestore';
import { issueInvoice } from '@/lib/finance/taxInvoice/issueFlow/issueService';
import { modifyInvoice } from '@/lib/finance/taxInvoice/issueFlow/modifyService';
import { TaxFlowError } from '@/lib/finance/taxInvoice/issueFlow/errors';

describe('AUDFIXB Task 9: modifyInvoice errors and unit price 0', () => {
  let db: MockFirestore;
  const cc = 'COMP001';
  const uid = 'USER001';

  beforeEach(() => {
    db = createMockFirestore();
    db._setDoc(`Companies/${cc}`, {
      company_code: cc,
      business_number: '1432902140',
      company_name: '테스트회사',
      ceo_name: '대표자',
      email: 'test@example.com',
      ai_token_balance: 300,
      document_profile: {
        company_name: '테스트회사',
        ceo_name: '대표자',
        address: '서울시 강남구 테헤란로 123',
        biz_no: '1432902140',
        email: 'test@example.com',
      },
    });
    db._setDoc(`Companies/${cc}/TaxInvoices/inv-org`, {
      type: '매출',
      issue_type: 'NORMAL',
      issue_state: 'ISSUED',
      provider_env: 'mock',
      nts_confirm_no: '20261105-41000000-00000001',
      date: '2026-11-05',
      write_date: '2026-11-05',
      supply_amount: 100000,
      tax_amount: 10000,
      buyer_snapshot: {
        corp_num: '1018100340',
        corp_name: '구매사',
        ceo_name: '구매대표',
        addr: '서울시',
      },
    });
  });

  const makeDeps = (mDb: MockFirestore) => ({
    db: mDb,
    mode: 'mock' as const,
    todayKst: () => '2026-11-05',
    nowMs: () => Date.now(),
    serverTimestamp: () => new Date(),
    loadHolidays: async () => [],
    provider: {
      registIssue: async () => ({ ok: true, confirmNum: 'NTS-CONFIRM-001' }),
      getInfo: async () => ({ ok: true, state: { stateCode: 300 } }),
      cancelIssue: async () => ({ ok: true }),
    },
  });

  it('1. 수정발행 사유 1은 문서 2장이므로 400토큰 필요 → 잔액 300일 때 409 INSUFFICIENT_TOKENS 던짐', async () => {
    const deps = makeDeps(db);
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    try {
      await modifyInvoice(deps as any, actor as any, {
        invoiceId: 'inv-org',
        key: 'mod-key-1',
        reason: 1, // 2 documents
        input: { corrected_supply: 120000 },
      });
      expect.fail('should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(TaxFlowError);
      expect(err.code).toBe('INSUFFICIENT_TOKENS');
      expect(err.status).toBe(409);
      expect(err.detail.required).toBe(400);
      expect(err.detail.balance).toBe(300);
    }
  });

  it('2. 단가 0일 때 issueInvoice는 토큰 예약 없이 무료 발행 성공', async () => {
    db._setDoc('SystemConfig/Pricing', { tax_invoice_tokens_per_issue: 0 });
    db._setDoc(`Companies/${cc}`, {
      ...db._getDoc(`Companies/${cc}`).data(),
      ai_token_balance: 0,
    });
    db._setDoc(`Companies/${cc}/TaxInvoices/inv-new`, {
      type: '매출',
      issue_type: 'NORMAL',
      provider_env: 'mock',
      write_date: '2026-11-05',
      supply_amount: 50000,
      tax_amount: 5000,
      buyer_snapshot: {
        corp_num: '1018100340',
        corp_name: '구매사',
        ceo_name: '구매대표',
        addr: '서울시',
      },
    });

    const deps = makeDeps(db);
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    const res = await issueInvoice(deps as any, actor as any, {
      invoiceId: 'inv-new',
      key: 'issue-key-free',
      itemName: '용역비',
      buyer: null,
      confirmDuplicate: false,
    });

    expect(res).toBeDefined();
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(0);
    const reservedDocs = db._queryDocs('IdempotencyKeys', []);
    expect(reservedDocs).toHaveLength(0);
  });

  it('3. 트랜잭션 도중 토큰 부족 에러 발생 시 409 INSUFFICIENT_TOKENS 로 변환', async () => {
    db._setDoc(`Companies/${cc}`, {
      ...db._getDoc(`Companies/${cc}`).data(),
      ai_token_balance: 200,
    });

    const deps = makeDeps(db);
    const actor = { cc, uid, userData: {}, branchSwitch: null };

    const origRunTx = db.runTransaction.bind(db);
    db.runTransaction = async (cb: any) => {
      db._setDoc(`Companies/${cc}`, {
        ...db._getDoc(`Companies/${cc}`).data(),
        ai_token_balance: 0,
      });
      return origRunTx(cb);
    };

    try {
      await modifyInvoice(deps as any, actor as any, {
        invoiceId: 'inv-org',
        key: 'mod-race-1',
        reason: 2, // 1장 (200토큰)
        input: { change_supply: 10000, change_date: '2026-11-05' },
      });
      expect.fail('should have thrown');
    } catch (err: any) {
      expect(err).toBeInstanceOf(TaxFlowError);
      expect(err.code).toBe('INSUFFICIENT_TOKENS');
      expect(err.status).toBe(409);
    }
  });
});
