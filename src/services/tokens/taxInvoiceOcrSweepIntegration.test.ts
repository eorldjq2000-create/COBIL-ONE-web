import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMockFirestore, MockFirestore, MockTransaction, MockQuery } from './tokenTestFirestore';
import { reserveTaxInvoiceTokenLocksInTx } from './tokenConsumers';
import { refundOcrLock } from './ocrTokenLock';
import { refreshInvoice } from '@/lib/finance/taxInvoice/issueFlow/refreshService';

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

describe('AUDFIXB 1: OCR 스윕의 세금계산서 예약 환원 방지 통합 검증', () => {
  let db: MockFirestore;
  const cc = 'COMP_SWEEP_TEST';
  const uid = 'user-sweep';
  const invoiceId = 'inv-sweep-1';

  beforeEach(() => {
    db = createMockFirestore();
    db._setDoc(`Companies/${cc}`, {
      company_code: cc,
      ai_token_balance: 1000,
    });
    db._setDoc(`Companies/${cc}/TaxInvoices/${invoiceId}`, {
      type: '매출',
      issue_state: 'UNKNOWN',
      mgt_key: 'MGT-SWEEP-1',
      provider_env: 'mock',
      supplier_snapshot: { corp_num: '1234567890' },
      token_lock_key: `tax-inv-${invoiceId}-attempt-1`,
    });
  });

  it('예약 문서의 상태는 TI_RESERVED이어야 하며, OCR 스윕(status==PROCESSING)에 걸리지 않고 refresh ISSUED 시 정상 확정되어야 한다', async () => {
    // 1. 토큰 예약 생성
    await db.runTransaction(async (t) => {
      await reserveTaxInvoiceTokenLocksInTx(t, db, cc, [{
        invoiceId,
        attempt: 1,
        uid,
        tokens: 200,
      }]);
    });

    const keyDocPath = `IdempotencyKeys/tax-inv-${invoiceId}-attempt-1`;
    const keySnapBefore = db._getDoc(keyDocPath);
    expect(keySnapBefore.exists).toBe(true);
    // 예약 status는 TI_RESERVED 여야 함 (현재 구현은 PROCESSING 이어서 실패)
    expect(keySnapBefore.data().status).toBe('TI_RESERVED');

    // 2. OCR 스윕 시뮬레이션: status == 'PROCESSING' 인 작업만 환원
    const processingJobs = await db.collection('IdempotencyKeys')
      .where('status', '==', 'PROCESSING')
      .get();

    for (const doc of processingJobs.docs) {
      await refundOcrLock(db as any, doc.data().company_code || cc, doc.id, {
        description: '타임아웃 유령 작업 자동 환불',
        keyStatus: 'REFUNDED',
      });
    }

    // OCR 스윕 후에도 세금계산서 예약 키는 환원되지 않아야 함
    const keySnapAfterSweep = db._getDoc(keyDocPath);
    expect(keySnapAfterSweep.data().status).toBe('TI_RESERVED');

    // 3. 팝빌 조회 결과 ISSUED 확정 시 refreshInvoice 호출
    const deps = {
      db,
      mode: 'mock' as const,
      provider: {
        registIssue: vi.fn(),
        getInfo: vi.fn().mockResolvedValue({
          ok: true,
          state: {
            stateCode: 300,
            ntsStatus: 'SUCCESS',
            ntsConfirmNum: '20261105-41000000-00000001',
          },
        }),
        cancelIssue: vi.fn(),
      },
      nowMs: () => 1730700000000,
      todayKst: () => '2026-11-05',
      serverTimestamp: () => new Date(),
      loadHolidays: async () => [],
    };

    await refreshInvoice(deps as any, null, cc, invoiceId);

    // refresh 후 IdempotencyKeys 는 COMPLETED 로 확정되고 토큰 잔액은 800 (1000 - 200) 유지
    const keySnapAfterRefresh = db._getDoc(keyDocPath);
    expect(keySnapAfterRefresh.data().status).toBe('COMPLETED');

    const compSnap = db._getDoc(`Companies/${cc}`);
    expect(compSnap.data().ai_token_balance).toBe(800);
  });
});
