import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMockFirestore } from '@/services/tokens/tokenTestFirestore';
import { processAiTokenPurchase } from './paymentProcessor';

const mockDbState = vi.hoisted(() => ({
  db: null as any,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => mockDbState.db,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: () => new Date(),
    increment: (n: number) => n,
  },
}));

describe('processAiTokenPurchase with token lots (SPEC §9-6 S4)', () => {
  let db: ReturnType<typeof createMockFirestore>;

  beforeEach(() => {
    db = createMockFirestore();
    mockDbState.db = db;
  });

  it('processedPayments/{paymentId}가 이미 존재하면 쓰기 없이 멱등하게 즉시 종료한다', async () => {
    const cc = 'COMP_IDEM';
    const paymentId = 'pay_idem_001';
    db._setDoc(`Companies/${cc}`, { company_code: cc, ai_token_balance: 1000, token_lots_migrated_at: new Date() });
    db._setDoc(`Companies/${cc}/processedPayments/${paymentId}`, { paymentId, type: 'ai_token_purchase' });
    db._setDoc(`PendingPayments/${paymentId}`, { status: 'PENDING' });

    await processAiTokenPurchase({ company_code: cc, tokenAmount: 500, uid: 'u1', amount: 5500 }, paymentId);

    const pending = db._getDoc(`PendingPayments/${paymentId}`).data();
    expect(pending.status).toBe('PENDING');
    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(1000);
    const lotSnap = db._getDoc(`Companies/${cc}/TokenLots/PAY_${paymentId}`);
    expect(lotSnap.exists).toBe(false);
  });

  it('S4: 묶음 모드 회사 구매 시 PAY_ 묶음 생성, 원장 배분, 잔액 갱신, processedPayments 및 pending SUCCESS 기록', async () => {
    const cc = 'COMP_MIGRATED';
    const paymentId = 'pay_s4_002';
    db._setDoc(`Companies/${cc}`, {
      company_code: cc,
      ai_token_balance: 500,
      token_lots_migrated_at: new Date('2026-09-01'),
    });
    db._setDoc(`Companies/${cc}/TokenLots/lot_pre`, {
      id: 'lot_pre',
      kind: 'BONUS',
      source: 'SIGNUP',
      granted: 500,
      remaining: 500,
      status: 'ACTIVE',
    });
    db._setDoc(`PendingPayments/${paymentId}`, { status: 'PENDING' });

    await processAiTokenPurchase(
      { company_code: cc, tokenAmount: 1000, uid: 'buyer1', amount: 11000 },
      paymentId
    );

    const pending = db._getDoc(`PendingPayments/${paymentId}`).data();
    expect(pending.status).toBe('SUCCESS');

    const processed = db._getDoc(`Companies/${cc}/processedPayments/${paymentId}`).data();
    expect(processed.paymentId).toBe(paymentId);
    expect(processed.type).toBe('ai_token_purchase');

    const lot = db._getDoc(`Companies/${cc}/TokenLots/PAY_${paymentId}`).data();
    expect(lot.kind).toBe('PAID');
    expect(lot.source).toBe('PURCHASE');
    expect(lot.granted).toBe(1000);
    expect(lot.remaining).toBe(1000);
    expect(lot.paid_won).toBe(11000);
    expect(lot.unit_price_won).toBe(11);
    expect(lot.status).toBe('ACTIVE');
    expect(lot.payment_id).toBe(paymentId);
    expect(lot.expires_at).toBeDefined();

    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(1500);

    const allDocs = Array.from(db.dump().keys());
    const txKey = allDocs.find((k) => k.startsWith(`Companies/${cc}/CoinTransactions/`));
    expect(txKey).toBeDefined();
    const tx = db._getDoc(txKey!).data();
    expect(tx.type).toBe('PURCHASE');
    expect(tx.amount).toBe(1000);
    expect(tx.allocations).toEqual([{ lot_id: `PAY_${paymentId}`, kind: 'PAID', amount: 1000 }]);
    expect(tx.balance_after).toBe(1500);
    expect(tx.status).toBe('COMPLETED');
  });

  it('레거시 회사(이관 전) 구매 시 묶음 없이 잔액만 증가하고 legacy 원장이 생성된다', async () => {
    const cc = 'COMP_LEGACY';
    const paymentId = 'pay_leg_003';
    db._setDoc(`Companies/${cc}`, {
      company_code: cc,
      ai_token_balance: 10000,
    });
    db._setDoc(`PendingPayments/${paymentId}`, { status: 'PENDING' });

    await processAiTokenPurchase(
      { company_code: cc, tokenAmount: 2000, uid: 'buyer2', amount: 22000 },
      paymentId
    );

    const comp = db._getDoc(`Companies/${cc}`).data();
    expect(comp.ai_token_balance).toBe(12000);

    const lotSnap = db._getDoc(`Companies/${cc}/TokenLots/PAY_${paymentId}`);
    expect(lotSnap.exists).toBe(false);

    const allDocs = Array.from(db.dump().keys());
    const txKey = allDocs.find((k) => k.startsWith(`Companies/${cc}/CoinTransactions/`));
    expect(txKey).toBeDefined();
    const tx = db._getDoc(txKey!).data();
    expect(tx.type).toBe('PURCHASE');
    expect(tx.amount).toBe(2000);
    expect(tx.legacy).toBe(true);
    expect(tx.allocations).toEqual([]);
    expect(tx.balance_after).toBe(12000);
  });
});
