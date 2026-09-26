import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMockFirestore } from './tokenTestFirestore';
import { requestRefund, cancelRefund } from './tokenRefundRequest';

vi.mock('@/lib/audit/wormLogger', () => ({
  logWORMEvent: vi.fn().mockResolvedValue(undefined),
}));

describe('tokenRefundRequest', () => {
  const cc = 'TEST_CO';
  const uid = 'user_master';
  let db: any;

  beforeEach(() => {
    db = createMockFirestore();
    db._setDoc(`Companies/${cc}`, {
      ai_token_balance: 15000,
      token_lots_migrated_at: new Date(),
      token_contract_mode: 'STANDARD',
    });
    db._setDoc(`Companies/${cc}/TokenLots/lot_paid_1`, {
      kind: 'PAID', source: 'PURCHASE', granted: 10000, remaining: 10000,
      paid_won: 11000, payment_id: 'imp_123', status: 'ACTIVE',
      purchased_at: new Date(), expires_at: new Date(Date.now() + 86400000 * 365),
    });
    db._setDoc(`Companies/${cc}/TokenLots/lot_bonus_1`, {
      kind: 'BONUS', source: 'SIGNUP', granted: 5000, remaining: 5000,
      paid_won: null, payment_id: null, status: 'ACTIVE',
      purchased_at: new Date(), expires_at: new Date(Date.now() + 86400000 * 180),
    });
  });

  // SPEC §9 7번 1: 대표 아님 403·쓰기 0회
  it('대표 아님 403·쓰기 0회', async () => {
    const initialDump = db.dump();
    await expect(requestRefund(db, { cc, lot_id: 'lot_paid_1', idempotency_key: 'k1', uid: 'staff1', role: 'staff' }))
      .rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 });
    expect(db.dump().size).toBe(initialDump.size);
  });

  // SPEC §9 7번 2: INVOICED 409
  it('INVOICED 409', async () => {
    db._setDoc(`Companies/${cc}`, { ai_token_balance: 15000, token_lots_migrated_at: new Date(), token_contract_mode: 'INVOICED' });
    await expect(requestRefund(db, { cc, lot_id: 'lot_paid_1', idempotency_key: 'k2', uid, role: 'master' }))
      .rejects.toMatchObject({ code: 'CONTRACT_TERMS', statusCode: 409 });
  });

  // SPEC §9 7번 3: 보너스 400
  it('보너스 400', async () => {
    await expect(requestRefund(db, { cc, lot_id: 'lot_bonus_1', idempotency_key: 'k3', uid, role: 'master' }))
      .rejects.toMatchObject({ code: 'NOT_REFUNDABLE_BONUS', statusCode: 400 });
  });

  // SPEC §9 7번 4: 요청 → 동결·잔액 감소·원장
  it('요청 → 동결·잔액 감소·원장', async () => {
    const res = await requestRefund(db, { cc, lot_id: 'lot_paid_1', idempotency_key: 'k4', uid, role: 'master' });
    expect(res.status).toBe('REQUESTED');
    expect(res.quote_won).toBe(11000);
    expect(res.tokens).toBe(10000);

    const lot = db._getDoc(`Companies/${cc}/TokenLots/lot_paid_1`).data();
    expect(lot.status).toBe('REFUND_PENDING');
    expect(lot.refund_request_id).toBe(`${cc}_lot_paid_1`);

    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(5000); // 15000 - 10000 (보너스만 남음)

    const reqDoc = db._getDoc(`TokenRefundRequests/${cc}_lot_paid_1`).data();
    expect(reqDoc.status).toBe('REQUESTED');
    expect(reqDoc.tokens).toBe(10000);
  });

  // SPEC §9 7번 5: 같은 키 재요청 → 같은 응답·쓰기 0회
  it('같은 키 재요청 → 같은 응답·쓰기 0회', async () => {
    const first = await requestRefund(db, { cc, lot_id: 'lot_paid_1', idempotency_key: 'k5', uid, role: 'master' });
    const dumpAfterFirst = db.dump();
    const second = await requestRefund(db, { cc, lot_id: 'lot_paid_1', idempotency_key: 'k5', uid, role: 'master' });

    expect(second.request_id).toBe(first.request_id);
    expect(second.quote_won).toBe(first.quote_won);
    expect(second.status).toBe(first.status);
    expect(db.dump().size).toBe(dumpAfterFirst.size);
  });

  // SPEC §9 7번 6: 취소 → 복귀
  it('취소 → 복귀', async () => {
    await requestRefund(db, { cc, lot_id: 'lot_paid_1', idempotency_key: 'k6', uid, role: 'master' });
    await cancelRefund(db, cc, 'lot_paid_1', uid, 'master');

    const reqDoc = db._getDoc(`TokenRefundRequests/${cc}_lot_paid_1`).data();
    expect(reqDoc.status).toBe('CANCELLED');

    const lot = db._getDoc(`Companies/${cc}/TokenLots/lot_paid_1`).data();
    expect(lot.status).toBe('ACTIVE');

    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(15000);
  });

  // SPEC §9 7번 7: PG_REQUESTED에서 취소 409
  it('PG_REQUESTED에서 취소 409', async () => {
    await requestRefund(db, { cc, lot_id: 'lot_paid_1', idempotency_key: 'k7', uid, role: 'master' });
    db._updateDoc(`TokenRefundRequests/${cc}_lot_paid_1`, { status: 'PG_REQUESTED' });

    await expect(cancelRefund(db, cc, 'lot_paid_1', uid, 'master'))
      .rejects.toMatchObject({ code: 'REFUND_IN_PROGRESS', statusCode: 409 });
  });

  // SPEC §9 7번 8: 반려 뒤 재요청 → history 1건
  it('반려 뒤 재요청 → history 1건', async () => {
    await requestRefund(db, { cc, lot_id: 'lot_paid_1', idempotency_key: 'k8_1', uid, role: 'master' });
    db._updateDoc(`TokenRefundRequests/${cc}_lot_paid_1`, { status: 'REJECTED', reject_reason: '사유 미흡', processed_by: 'admin' });
    db._updateDoc(`Companies/${cc}/TokenLots/lot_paid_1`, { status: 'ACTIVE' });
    db._updateDoc(`Companies/${cc}`, { ai_token_balance: 15000 });

    const res = await requestRefund(db, { cc, lot_id: 'lot_paid_1', idempotency_key: 'k8_2', uid, role: 'master' });
    expect(res.status).toBe('REQUESTED');

    const reqDoc = db._getDoc(`TokenRefundRequests/${cc}_lot_paid_1`).data();
    expect(reqDoc.history).toHaveLength(1);
    expect(reqDoc.history[0].status).toBe('REJECTED');
    expect(reqDoc.history[0].reject_reason).toBe('사유 미흡');
  });

  // FIX-TB 1: 취소 뒤 재요청 → 성공·history 1건·undefined 값 없음
  it('취소 뒤 재요청 → 성공·history 1건·undefined 값 없음', async () => {
    await requestRefund(db, { cc, lot_id: 'lot_paid_1', idempotency_key: 'k_req1', uid, role: 'master' });
    await cancelRefund(db, cc, 'lot_paid_1', uid, 'master');
    const res = await requestRefund(db, { cc, lot_id: 'lot_paid_1', idempotency_key: 'k_req2', uid, role: 'master' });
    expect(res.status).toBe('REQUESTED');

    const reqDoc = db._getDoc(`TokenRefundRequests/${cc}_lot_paid_1`).data();
    expect(reqDoc.history).toHaveLength(1);
    expect(reqDoc.history[0].status).toBe('CANCELLED');
    expect('reject_reason' in reqDoc.history[0]).toBe(false);
  });

  // FIX-TB 2: 만료일 지난 묶음의 요청 취소 → 묶음 ACTIVE·잔액 = Σ ACTIVE
  it('만료일 지난 묶음의 요청 취소 → 묶음 ACTIVE·잔액 = Σ ACTIVE', async () => {
    db._setDoc(`Companies/${cc}/TokenLots/lot_exp_past`, {
      kind: 'PAID', source: 'PURCHASE', granted: 1000, remaining: 1000,
      paid_won: 1100, payment_id: 'imp_exp', status: 'ACTIVE',
      purchased_at: new Date(Date.now() - 86400000 * 20),
      expires_at: new Date(Date.now() + 86400000),
    });
    db._updateDoc(`Companies/${cc}`, { ai_token_balance: 16000 });

    await requestRefund(db, { cc, lot_id: 'lot_exp_past', idempotency_key: 'k_past1', uid, role: 'master' });

    // 요청과 취소 사이에 회사 잔액을 불일치 값(99999)으로 바꾼 뒤에도 취소 결과 잔액이 Σ ACTIVE(16000)인지 검증
    db._updateDoc(`Companies/${cc}`, { ai_token_balance: 99999 });

    db._updateDoc(`Companies/${cc}/TokenLots/lot_exp_past`, {
      expires_at: new Date(Date.now() - 86400000),
    });

    await cancelRefund(db, cc, 'lot_exp_past', uid, 'master');

    const lot = db._getDoc(`Companies/${cc}/TokenLots/lot_exp_past`).data();
    expect(lot.status).toBe('ACTIVE');

    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(16000);
  });
});
