import { describe, it, expect, vi } from 'vitest';
import { createMockFirestore, MockFirestore, MockTransaction, MockQuery } from './tokenTestFirestore';
import { applyProviderState } from '@/lib/finance/taxInvoice/providerState';
import { refreshInvoice } from '@/lib/finance/taxInvoice/issueFlow/refreshService';
import { reserveTaxInvoiceTokenLocksInTx } from './tokenConsumers';

if (!(MockTransaction.prototype as any).create) {
  (MockTransaction.prototype as any).create = function (ref: any, data: any) {
    if (this.db._getDoc(ref.path).exists) {
      const err: any = new Error('Document already exists');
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

describe('AUDFIXB 8: 세금계산서 예약의 출구 검증', () => {
  const cc = 'COMP_EXIT_TEST';
  const uid = 'user-exit';
  const invoiceId = 'inv-exit-1';

  it('1. providerState: notFound 시 7일 이상 경과하면 FAILED 로 전이된다', () => {
    const doc = { issue_state: 'UNKNOWN_REVIEW' };
    const res = applyProviderState(doc, {
      notFound: true,
      elapsedMinutes: 7 * 24 * 60 + 1, // 7일 초과
    });

    expect(res.nextDoc.issue_state).toBe('FAILED');
    expect(res.flags.shouldPromptReissue).toBe(true);
  });

  it('2. refreshInvoice: 7일 지난 미발견 건은 FAILED로 전이되고 토큰이 환원된다', async () => {
    const db = createMockFirestore();
    const nowMs = 1730700000000;
    const sevenDaysAgoMs = nowMs - (7 * 24 * 60 * 60 * 1000 + 1000);

    db._setDoc(`Companies/${cc}`, {
      company_code: cc,
      ai_token_balance: 800, // 200 이미 예약 차감됨
    });

    db._setDoc(`Companies/${cc}/TaxInvoices/${invoiceId}`, {
      type: '매출',
      issue_state: 'UNKNOWN_REVIEW',
      issue_started_at_ms: sevenDaysAgoMs,
      mgt_key: 'MGT-EXIT-1',
      provider_env: 'mock',
      supplier_snapshot: { corp_num: '1234567890' },
      token_lock_key: `tax-inv-${invoiceId}-attempt-1`,
    });

    db._setDoc(`IdempotencyKeys/tax-inv-${invoiceId}-attempt-1`, {
      status: 'TI_RESERVED',
      company_code: cc,
      uid,
      tokens: 200,
      invoice_id: invoiceId,
    });

    const deps = {
      db,
      mode: 'mock' as const,
      provider: {
        registIssue: vi.fn(),
        getInfo: vi.fn().mockResolvedValue({
          ok: true,
          notFound: true,
          message: '미등록 관리번호',
        }),
        cancelIssue: vi.fn(),
      },
      nowMs: () => nowMs,
      todayKst: () => '2026-11-05',
      serverTimestamp: () => new Date(),
      loadHolidays: async () => [],
    };

    const res = await refreshInvoice(deps as any, null, cc, invoiceId);
    expect(res.issue_state).toBe('FAILED');

    // 토큰 잔액 1000으로 환원
    const compDoc = db._getDoc(`Companies/${cc}`);
    expect(compDoc.data().ai_token_balance).toBe(1000);

    const keyDoc = db._getDoc(`IdempotencyKeys/tax-inv-${invoiceId}-attempt-1`);
    expect(keyDoc.data().status).toBe('FAILED');
  });
});
