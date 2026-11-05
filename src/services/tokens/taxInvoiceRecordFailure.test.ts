import { describe, it, expect, vi } from 'vitest';
import { createMockFirestore, MockFirestore, MockTransaction, MockQuery } from './tokenTestFirestore';
import { issueInvoice } from '@/lib/finance/taxInvoice/issueFlow/issueService';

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

describe('AUDFIXB 7: 공급자 호출 후 기록 예외 시 토큰 환원 방지 검증', () => {
  const cc = 'COMP_REC_FAIL';
  const uid = 'user-rec-fail';
  const invoiceId = 'inv-rec-1';

  it('공급자 호출 후 기록 예외 발생 시 토큰을 환원하지 않고 예약을 유지(TI_RESERVED)한다', async () => {
    const db = createMockFirestore();
    db._setDoc(`Companies/${cc}`, {
      company_code: cc,
      ai_token_balance: 1000,
      document_profile: {
        company_name: '공급사',
        ceo_name: '대표자',
        address: '서울시 강남구',
        biz_no: '2208162517',
      },
    });
    db._setDoc(`Companies/${cc}/TaxInvoices/${invoiceId}`, {
      type: '매출',
      write_date: '2026-11-05',
      date: '2026-11-05',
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

    let runTxCount = 0;
    const origRunTx = db.runTransaction.bind(db);
    db.runTransaction = async function <T>(updateFn: (t: any) => Promise<T>): Promise<T> {
      runTxCount++;
      // 첫 번째 tx는 발행 시작 트랜잭션 (예약 생성), 두 번째 tx는 결과 기록 트랜잭션
      if (runTxCount === 2) {
        throw new Error('Firestore network error during recording');
      }
      return origRunTx(updateFn);
    };

    const deps = {
      db,
      mode: 'mock' as const,
      provider: {
        registIssue: vi.fn().mockResolvedValue({
          ok: true,
          ntsConfirmNum: '20261105-41000000-99999999',
        }),
        getInfo: vi.fn(),
        cancelIssue: vi.fn(),
      },
      nowMs: () => 1730700000000,
      todayKst: () => '2026-11-05',
      serverTimestamp: () => new Date(),
      loadHolidays: async () => [],
    };

    const actor = { cc, uid, userData: {}, branchSwitch: null };

    await expect(
      issueInvoice(deps as any, actor as any, {
        invoiceId,
        key: 'idem-rec-fail',
        buyer: null,
        itemName: '상품',
        confirmDuplicate: false,
      })
    ).rejects.toThrow();

    // 환원 금지! 토큰 잔액은 800 (1000 - 200)으로 차감 유지되어야 함
    const compDoc = db._getDoc(`Companies/${cc}`);
    expect(compDoc.data().ai_token_balance).toBe(800);

    // 예약 키의 상태는 FAILED/REFUNDED가 아니라 TI_RESERVED로 남아있어야 함
    const keyDoc = db._getDoc(`IdempotencyKeys/tax-inv-${invoiceId}-attempt-1`);
    expect(keyDoc.exists).toBe(true);
    expect(keyDoc.data().status).toBe('TI_RESERVED');
  });
});
