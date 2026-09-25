import { describe, it, expect, beforeEach } from 'vitest';
import { createMockFirestore, MockFirestore, MockTransaction } from './tokenTestFirestore';
import { acquireOcrLock, completeOcrLock, refundOcrLock } from './ocrTokenLock';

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

describe('ocrTokenLock', () => {
  let db: MockFirestore;
  const cc = 'CORP_OCR';
  const uid = 'user_ocr_1';

  beforeEach(() => {
    db = createMockFirestore();
    db._setDoc(`Companies/${cc}`, {
      company_code: cc,
      token_lots_migrated_at: new Date('2026-09-01'),
      ai_token_balance: 100,
    });
    db._setDoc(`Companies/${cc}/TokenLots/lot_bonus`, {
      kind: 'BONUS', source: 'SIGNUP', granted: 30, remaining: 30, paid_won: null,
      purchased_at: new Date('2026-09-01'), expires_at: new Date('2027-09-01'),
      payment_id: null, status: 'ACTIVE',
    });
    db._setDoc(`Companies/${cc}/TokenLots/lot_paid`, {
      kind: 'PAID', source: 'PURCHASE', granted: 70, remaining: 70, paid_won: 7700,
      purchased_at: new Date('2026-09-01'), expires_at: new Date('2031-09-01'),
      payment_id: 'tokens_1', status: 'ACTIVE',
    });
  });

  it('1. 획득 -> 완료: PROCESSING 생성 후 COMPLETED 전이', async () => {
    const { ledgerId } = await acquireOcrLock(db, {
      cc, idempotencyKey: 'key_1', uid, description: '명함 OCR 분석',
      usageFeature: 'card_ocr', rateLimitUid: uid,
    });
    expect(ledgerId).toBeTruthy();

    const keyDoc = db._getDoc('IdempotencyKeys/key_1').data();
    expect(keyDoc.status).toBe('PROCESSING');
    expect(keyDoc.ledger_id).toBe(ledgerId);
    expect(keyDoc.tokens).toBe(10);

    const txDoc = db._getDoc(`Companies/${cc}/CoinTransactions/${ledgerId}`).data();
    expect(txDoc.status).toBe('PROCESSING');
    expect(txDoc.amount).toBe(-10);
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(90);

    await completeOcrLock(db, cc, 'key_1');
    expect(db._getDoc('IdempotencyKeys/key_1').data().status).toBe('COMPLETED');
    expect(db._getDoc(`Companies/${cc}/CoinTransactions/${ledgerId}`).data().status).toBe('COMPLETED');
  });

  it('2. 획득 -> 실패 반환: 원래 묶음 복구 및 card_ocr 사용량 환불 로그', async () => {
    const { ledgerId } = await acquireOcrLock(db, {
      cc, idempotencyKey: 'key_2', uid, description: '명함 OCR 분석',
      usageFeature: 'card_ocr', rateLimitUid: uid,
    });
    expect(db._getDoc(`Companies/${cc}/TokenLots/lot_bonus`).data().remaining).toBe(20);

    const res = await refundOcrLock(db, cc, 'key_2', {
      description: '명함 분석 시스템 오류 환불', keyStatus: 'FAILED', usageFeature: 'card_ocr',
    });
    expect(res.refunded).toBe(true);
    expect(res.restored).toBe(10);

    expect(db._getDoc('IdempotencyKeys/key_2').data().status).toBe('FAILED');
    expect(db._getDoc(`Companies/${cc}/TokenLots/lot_bonus`).data().remaining).toBe(30);
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(100);
    expect(db._getDoc(`Companies/${cc}/CoinTransactions/${ledgerId}`).data().status).toBe('FAILED');

    const refundTx = db._getDoc(`Companies/${cc}/CoinTransactions/${res.ledgerId}`).data();
    expect(refundTx.type).toBe('REFUND');
    expect(refundTx.restores).toBe(ledgerId);

    const usageLogs = Array.from(db.dump().entries())
      .filter(([k]) => k.startsWith(`Companies/${cc}/AiUsageLogs/`))
      .map(([, v]) => v);
    expect(usageLogs.length).toBe(2);
    expect(usageLogs.some((l) => l.tokens === 10)).toBe(true);
    expect(usageLogs.some((l) => l.tokens === -10)).toBe(true);
  });

  it('3. 키 COMPLETED 면 반환 0회 (쓰기 없음)', async () => {
    db._setDoc('IdempotencyKeys/key_comp', {
      status: 'COMPLETED', company_code: cc, ledger_id: 'tx_comp', tokens: 10,
    });
    const res = await refundOcrLock(db, cc, 'key_comp', {
      description: '오류 환불', keyStatus: 'FAILED',
    });
    expect(res.refunded).toBe(false);
    expect(res.restored).toBe(0);
    expect(db._getDoc('IdempotencyKeys/key_comp').data().status).toBe('COMPLETED');
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(100);
  });

  it('4. 청소 경로: keyStatus REFUNDED 로 전이', async () => {
    const { ledgerId } = await acquireOcrLock(db, {
      cc, idempotencyKey: 'key_sweep', uid, description: '영수증 OCR 분석',
    });
    const res = await refundOcrLock(db, cc, 'key_sweep', {
      description: '타임아웃 유령 작업 자동 환불', keyStatus: 'REFUNDED',
    });
    expect(res.refunded).toBe(true);
    expect(db._getDoc('IdempotencyKeys/key_sweep').data().status).toBe('REFUNDED');
    expect(db._getDoc(`Companies/${cc}/CoinTransactions/${ledgerId}`).data().status).toBe('REFUNDED');
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(100);
  });

  it('5. ledger_id 없는 옛 키 -> 10 레거시 반환', async () => {
    const legacyCc = 'CORP_LEGACY';
    db._setDoc(`Companies/${legacyCc}`, { company_code: legacyCc, ai_token_balance: 80 });
    db._setDoc('IdempotencyKeys/key_old', {
      // eslint-disable-next-line no-restricted-syntax
      status: 'PROCESSING', companyCode: legacyCc,
    });
    const res = await refundOcrLock(db, legacyCc, 'key_old', {
      description: '타임아웃 유령 작업 자동 환불', keyStatus: 'REFUNDED',
    });
    expect(res.refunded).toBe(true);
    expect(res.restored).toBe(10);
    expect(db._getDoc('IdempotencyKeys/key_old').data().status).toBe('REFUNDED');
    expect(db._getDoc(`Companies/${legacyCc}`).data().ai_token_balance).toBe(90);
  });

  it('6. 명함 레이트리밋 10초 예외 및 쓰기 0회', async () => {
    db._setDoc(`Companies/${cc}/RateLimits/${uid}`, {
      lastRequestTime: new Date(Date.now() - 3000),
    });
    await expect(
      acquireOcrLock(db, {
        cc, idempotencyKey: 'key_rate', uid, description: '명함 OCR 분석',
        rateLimitUid: uid,
      })
    ).rejects.toThrow('RATE_LIMIT_EXCEEDED');

    expect(db._getDoc('IdempotencyKeys/key_rate').exists).toBe(false);
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(100);
  });

  it('7. 읽기 전부 쓰기보다 먼저 (MockTransaction get-after-write 방어 통과)', async () => {
    db._setDoc(`Companies/${cc}/RateLimits/${uid}`, {
      lastRequestTime: new Date(Date.now() - 15000),
    });
    const { ledgerId } = await acquireOcrLock(db, {
      cc, idempotencyKey: 'key_order', uid, description: '명함 OCR 분석',
      usageFeature: 'card_ocr', rateLimitUid: uid,
    });
    expect(ledgerId).toBeTruthy();
    const refundRes = await refundOcrLock(db, cc, 'key_order', {
      description: '환불', keyStatus: 'FAILED', usageFeature: 'card_ocr',
    });
    expect(refundRes.refunded).toBe(true);
  });
});
