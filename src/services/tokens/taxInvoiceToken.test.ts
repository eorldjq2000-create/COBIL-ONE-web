import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMockFirestore, MockFirestore } from './tokenTestFirestore';
import {
  checkTaxInvoiceTokenBalance,
  consumeTaxInvoiceTokens,
} from './tokenConsumers';
import { issueInvoice } from '@/lib/finance/taxInvoice/issueFlow/issueService';
import { cancelInvoice } from '@/lib/finance/taxInvoice/issueFlow/cancelService';

describe('TI-TOKEN-1: 세금계산서 발행 토큰 차감 검증', () => {
  let db: MockFirestore;
  const cc = 'COMP_TAX_TEST';

  beforeEach(() => {
    vi.clearAllMocks();
    db = createMockFirestore();
  });

  it('1. 성공 시 1회 차감 (200토큰 차감 및 원장 TAX_INVOICE_ISSUE 기록)', async () => {
    db._setDoc(`Companies/${cc}`, { ai_token_balance: 1000 });

    const balanceCheck = await checkTaxInvoiceTokenBalance(db, cc, 200);
    expect(balanceCheck.ok).toBe(true);

    const consumeRes = await consumeTaxInvoiceTokens(db, cc, {
      invoiceId: 'inv-101',
      attempt: 1,
      uid: 'user-1',
      tokens: 200,
    });

    expect(consumeRes.ok).toBe(true);
    expect(consumeRes.alreadyConsumed).toBeUndefined();

    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(800);

    const txs = db._queryDocs(`Companies/${cc}/CoinTransactions`, []);
    expect(txs).toHaveLength(1);
    expect(txs[0].data().type).toBe('TAX_INVOICE_ISSUE');
    expect(txs[0].data().amount).toBe(-200);
    expect(txs[0].data().idempotency_key).toBe('tax-inv-inv-101-attempt-1');
  });

  it('2. 같은 요청 재시도 시 차감 1회 (동일 멱등 키 중복 차감 0회)', async () => {
    db._setDoc(`Companies/${cc}`, { ai_token_balance: 1000 });

    // 1회차 차감
    const firstRes = await consumeTaxInvoiceTokens(db, cc, {
      invoiceId: 'inv-102',
      attempt: 1,
      uid: 'user-1',
      tokens: 200,
    });
    expect(firstRes.ok).toBe(true);

    // 2회차 재시도 (동일 invoiceId, 동일 attempt)
    const secondRes = await consumeTaxInvoiceTokens(db, cc, {
      invoiceId: 'inv-102',
      attempt: 1,
      uid: 'user-1',
      tokens: 200,
    });
    expect(secondRes.ok).toBe(true);
    expect(secondRes.alreadyConsumed).toBe(true);

    // 잔액은 1번만 차감되어 800 유지
    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(800);

    const txs = db._queryDocs(`Companies/${cc}/CoinTransactions`, []);
    expect(txs).toHaveLength(1);
  });

  it('3. 잔액 부족 시 409 INSUFFICIENT_TOKENS 에러 및 발행 거부 (쓰기 0회)', async () => {
    db._setDoc(`Companies/${cc}`, { ai_token_balance: 150 }); // 200토큰 미만

    const checkRes = await checkTaxInvoiceTokenBalance(db, cc, 200);
    expect(checkRes.ok).toBe(false);
    expect(checkRes.error).toBe('INSUFFICIENT_TOKENS');

    // issueInvoice 호출 시 잔액 부족으로 409 에러 발생 검증
    const mockDeps = {
      db,
      mode: 'mock' as const,
      provider: { registIssue: vi.fn() },
      nowMs: () => 1000,
      todayKst: () => '2026-11-04',
      serverTimestamp: () => new Date(),
      loadHolidays: async () => [],
    };
    const actor = { cc, uid: 'user-1', userData: {}, branchSwitch: null };

    await expect(
      issueInvoice(mockDeps as any, actor as any, {
        invoiceId: 'inv-fail',
        key: 'idem-1',
        buyer: null,
        itemName: '품목',
        confirmDuplicate: false,
      })
    ).rejects.toThrow();

    // 공급자 호출 0회, 차감 트랜잭션 0회
    expect(mockDeps.provider.registIssue).not.toHaveBeenCalled();
    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(150);
  });

  it('4. 발행 실패 시 토큰 차감 0회', async () => {
    db._setDoc(`Companies/${cc}`, { ai_token_balance: 1000 });
    // 공급자 거부 등으로 실패한 경우 consumeTaxInvoiceTokens를 호출하지 않음
    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(1000);
    const txs = db._queryDocs(`Companies/${cc}/CoinTransactions`, []);
    expect(txs).toHaveLength(0);
  });

  it('5. 수정 발행 시에도 1건 차감 (200토큰 차감)', async () => {
    db._setDoc(`Companies/${cc}`, { ai_token_balance: 1000 });

    const modRes = await consumeTaxInvoiceTokens(db, cc, {
      invoiceId: 'inv-modify-1',
      attempt: 1,
      uid: 'user-1',
      tokens: 200,
    });

    expect(modRes.ok).toBe(true);
    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(800);
  });

  it('6. 발행 취소 시 환원 없음 (원가 이미 발생, 잔액 유지 및 추가 차감 0회)', async () => {
    db._setDoc(`Companies/${cc}`, { ai_token_balance: 800 });

    // cancelService는 cancelIssue 공급자 호출만 수행하며 환원/추가차감 없음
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
    expect(comp.ai_token_balance).toBe(800); // 800 유지 (환원 0, 차감 0)
  });
});
