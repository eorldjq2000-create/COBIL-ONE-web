import { describe, it, expect, beforeEach } from 'vitest';
import { createMockFirestore, MockFirestore } from './tokenTestFirestore';
import { restoreTokens, writeGrant, readTokenState } from './tokenLedger';

describe('tokenLedger.restore & grant', () => {
  let db: MockFirestore;
  const cc = 'RESTORE_CORP';

  beforeEach(() => {
    db = createMockFirestore();
    db._setDoc(`Companies/${cc}`, {
      company_code: cc,
      token_lots_migrated_at: new Date('2026-09-01'),
      ai_token_balance: 70,
    });
    db._setDoc(`Companies/${cc}/TokenLots/lot_existing`, {
      kind: 'BONUS', source: 'SIGNUP', granted: 70, remaining: 70, paid_won: null,
      purchased_at: new Date('2026-09-01'), expires_at: new Date('2027-09-01'),
      payment_id: null, status: 'ACTIVE',
    });
  });

  describe('restoreTokens (S2)', () => {
    it('restores tokens back to original lot and sets DEPLETED back to ACTIVE', async () => {
      db._setDoc(`Companies/${cc}/TokenLots/lot_depleted`, {
        kind: 'PAID', source: 'PURCHASE', granted: 100, remaining: 0, paid_won: 11000,
        purchased_at: new Date('2026-09-01'), expires_at: new Date('2031-09-01'),
        payment_id: 'tokens_1', status: 'DEPLETED',
      });
      db._setDoc(`Companies/${cc}/CoinTransactions/tx_original`, {
        type: 'USAGE', amount: -50, status: 'PROCESSING', description: 'OCR 작업',
        allocations: [{ lot_id: 'lot_depleted', kind: 'PAID', amount: 50 }],
        balance_after: 70,
      });

      const res = await restoreTokens(db, cc, 'tx_original', {
        description: '문서 분석 시스템 오류 환불',
      });
      expect(res.restored).toBe(50);

      const lot = db._getDoc(`Companies/${cc}/TokenLots/lot_depleted`).data();
      expect(lot.remaining).toBe(50);
      expect(lot.status).toBe('ACTIVE');

      const comp = db._getDoc(`Companies/${cc}`).data();
      expect(comp.ai_token_balance).toBe(120);

      const origTx = db._getDoc(`Companies/${cc}/CoinTransactions/tx_original`).data();
      expect(origTx.status).toBe('FAILED');

      const refundTx = db._getDoc(`Companies/${cc}/CoinTransactions/${res.ledgerId}`).data();
      expect(refundTx.type).toBe('REFUND');
      expect(refundTx.amount).toBe(50);
      expect(refundTx.restores).toBe('tx_original');
      expect(refundTx.allocations).toEqual([{ lot_id: 'lot_depleted', kind: 'PAID', amount: 50 }]);
    });

    it('creates RESTORE bonus lot if original lot is EXPIRED or REFUNDED', async () => {
      db._setDoc(`Companies/${cc}/TokenLots/lot_expired`, {
        kind: 'PAID', source: 'PURCHASE', granted: 100, remaining: 0, paid_won: 11000,
        purchased_at: new Date('2026-01-01'), expires_at: new Date('2026-08-01'),
        payment_id: 'tokens_1', status: 'EXPIRED',
      });
      db._setDoc(`Companies/${cc}/CoinTransactions/tx_expired_orig`, {
        type: 'USAGE', amount: -20, status: 'PROCESSING', description: 'OCR',
        allocations: [{ lot_id: 'lot_expired', kind: 'PAID', amount: 20 }],
      });

      const res = await restoreTokens(db, cc, 'tx_expired_orig', { description: '환불' });
      expect(res.restored).toBe(20);

      const restoreLotId = `RESTORE_tx_expired_orig`;
      const restoreLot = db._getDoc(`Companies/${cc}/TokenLots/${restoreLotId}`).data();
      expect(restoreLot.kind).toBe('BONUS');
      expect(restoreLot.source).toBe('RESTORE');
      expect(restoreLot.remaining).toBe(20);
      expect(restoreLot.status).toBe('ACTIVE');

      const comp = db._getDoc(`Companies/${cc}`).data();
      expect(comp.ai_token_balance).toBe(90); // 70 + 20
    });

    it('does 0 writes if original ledger is already FAILED', async () => {
      db._setDoc(`Companies/${cc}/CoinTransactions/tx_already_failed`, {
        type: 'USAGE', amount: -10, status: 'FAILED', description: 'OCR',
      });
      const dumpBefore = db.dump().size;
      const res = await restoreTokens(db, cc, 'tx_already_failed', { description: '중복 환불' });
      expect(res.restored).toBe(0);
      expect(db.dump().size).toBe(dumpBefore);
    });

    it('원 원장 REFUNDED → 쓰기 0', async () => {
      db._setDoc(`Companies/${cc}/CoinTransactions/tx_already_refunded`, {
        type: 'USAGE', amount: -10, status: 'REFUNDED', description: 'OCR',
      });
      const dumpBefore = db.dump().size;
      const res = await restoreTokens(db, cc, 'tx_already_refunded', { description: '중복 환불' });
      expect(res.restored).toBe(0);
      expect(db.dump().size).toBe(dumpBefore);
    });

    it('creates RESTORE bonus lot when legacy ledger (empty allocations) is refunded on migrated company', async () => {
      db._setDoc(`Companies/${cc}/CoinTransactions/tx_legacy`, {
        type: 'USAGE', amount: -30, status: 'PROCESSING', description: '이관 전 OCR',
        allocations: [], legacy: true,
      });
      const res = await restoreTokens(db, cc, 'tx_legacy', { description: '이관 후 실패 환불' });
      expect(res.restored).toBe(30);

      const restoreLot = db._getDoc(`Companies/${cc}/TokenLots/RESTORE_tx_legacy`).data();
      expect(restoreLot.kind).toBe('BONUS');
      expect(restoreLot.remaining).toBe(30);
    });

    it('handles legacy company restore directly on balance without lots', async () => {
      db._setDoc('Companies/LEGACY_CORP', { company_code: 'LEGACY_CORP', ai_token_balance: 500 });
      db._setDoc('Companies/LEGACY_CORP/CoinTransactions/tx_leg', {
        type: 'USAGE', amount: -10, status: 'PROCESSING', description: 'OCR',
      });
      const res = await restoreTokens(db, 'LEGACY_CORP', 'tx_leg', { description: '레거시 환불' });
      expect(res.restored).toBe(10);
      const comp = db._getDoc('Companies/LEGACY_CORP').data();
      expect(comp.ai_token_balance).toBe(510);
    });
  });

  describe('writeGrant', () => {
    it('creates TokenLot and records allocation on migrated company', async () => {
      const grantRes = await db.runTransaction(async (t) => {
        const state = await readTokenState(t, db, cc);
        return writeGrant(
          t, db, state,
          {
            id: 'PAY_NEW_1', kind: 'PAID', source: 'PURCHASE', granted: 1000,
            paid_won: 11000, purchased_at: new Date('2026-09-20'),
            expires_at: new Date('2031-09-20'), payment_id: 'tokens_p1',
          },
          { type: 'PURCHASE', description: '토큰 구매' }
        );
      });

      expect(grantRes.lotId).toBe('PAY_NEW_1');
      const lot = db._getDoc(`Companies/${cc}/TokenLots/PAY_NEW_1`).data();
      expect(lot.remaining).toBe(1000);
      expect(lot.unit_price_won).toBe(11);

      const comp = db._getDoc(`Companies/${cc}`).data();
      expect(comp.ai_token_balance).toBe(1070); // 70 + 1000

      const tx = db._getDoc(`Companies/${cc}/CoinTransactions/${grantRes.ledgerId}`).data();
      expect(tx.type).toBe('PURCHASE');
      expect(tx.amount).toBe(1000);
      expect(tx.allocations).toEqual([{ lot_id: 'PAY_NEW_1', kind: 'PAID', amount: 1000 }]);
    });

    it('updates only balance and does not create lot on legacy company', async () => {
      db._setDoc('Companies/LEGACY_BUYER', { company_code: 'LEGACY_BUYER', ai_token_balance: 10000 });
      const grantRes = await db.runTransaction(async (t) => {
        const state = await readTokenState(t, db, 'LEGACY_BUYER');
        return writeGrant(
          t, db, state,
          {
            id: 'PAY_LEG_1', kind: 'PAID', source: 'PURCHASE', granted: 1000,
            paid_won: 11000, purchased_at: new Date(), expires_at: new Date(), payment_id: 'p_leg',
          },
          { type: 'PURCHASE', description: '레거시 구매' }
        );
      });

      expect(grantRes.lotId).toBe('');
      const lotSnap = db._getDoc('Companies/LEGACY_BUYER/TokenLots/PAY_LEG_1');
      expect(lotSnap.exists).toBe(false);

      const comp = db._getDoc('Companies/LEGACY_BUYER').data();
      expect(comp.ai_token_balance).toBe(11000);

      const tx = db._getDoc(`Companies/LEGACY_BUYER/CoinTransactions/${grantRes.ledgerId}`).data();
      expect(tx.legacy).toBe(true);
      expect(tx.allocations).toEqual([]);
    });
  });
});
