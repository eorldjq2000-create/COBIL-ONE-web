import { describe, it, expect, beforeEach } from 'vitest';
import { createMockFirestore, MockFirestore } from './tokenTestFirestore';
import { readTokenState, writeConsume, consumeTokens, TokenError } from './tokenLedger';

describe('tokenLedger', () => {
  let db: MockFirestore;
  const cc = 'COBIL_CORP';

  beforeEach(() => {
    db = createMockFirestore();
  });

  describe('migrated company consumption (S1)', () => {
    beforeEach(() => {
      db._setDoc(`Companies/${cc}`, {
        company_code: cc,
        token_lots_migrated_at: new Date('2026-09-01'),
        ai_token_balance: 130,
      });
      db._setDoc(`Companies/${cc}/TokenLots/lot_bonus`, {
        kind: 'BONUS', source: 'SIGNUP', granted: 30, remaining: 30, paid_won: null,
        purchased_at: new Date('2026-09-01'), expires_at: new Date('2027-09-01'),
        payment_id: null, status: 'ACTIVE',
      });
      db._setDoc(`Companies/${cc}/TokenLots/lot_paid`, {
        kind: 'PAID', source: 'PURCHASE', granted: 100, remaining: 100, paid_won: 11000,
        purchased_at: new Date('2026-09-01'), expires_at: new Date('2031-09-01'),
        payment_id: 'tokens_1', status: 'ACTIVE',
      });
    });

    it('S1: consumes bonus 10 -> bonus 20, paid 100, balance 120', async () => {
      const res = await consumeTokens(db, cc, {
        amount: 10, type: 'USAGE', description: '명함 OCR 분석', uid: 'user_1',
      });
      expect(res.allocations).toEqual([{ lot_id: 'lot_bonus', kind: 'BONUS', amount: 10 }]);
      expect(res.balanceAfter).toBe(120);

      const bonusDoc = db._getDoc(`Companies/${cc}/TokenLots/lot_bonus`).data();
      const paidDoc = db._getDoc(`Companies/${cc}/TokenLots/lot_paid`).data();
      const companyDoc = db._getDoc(`Companies/${cc}`).data();
      expect(bonusDoc.remaining).toBe(20);
      expect(bonusDoc.status).toBe('ACTIVE');
      expect(paidDoc.remaining).toBe(100);
      expect(companyDoc.ai_token_balance).toBe(120);

      // Next consume 50: bonus 20 depleted, paid 30 consumed
      const res2 = await consumeTokens(db, cc, {
        amount: 50, type: 'USAGE', description: '영수증 OCR 분석', uid: 'user_1',
      });
      expect(res2.allocations).toEqual([
        { lot_id: 'lot_bonus', kind: 'BONUS', amount: 20 },
        { lot_id: 'lot_paid', kind: 'PAID', amount: 30 },
      ]);
      expect(res2.balanceAfter).toBe(70);

      const bonusDoc2 = db._getDoc(`Companies/${cc}/TokenLots/lot_bonus`).data();
      const paidDoc2 = db._getDoc(`Companies/${cc}/TokenLots/lot_paid`).data();
      const companyDoc2 = db._getDoc(`Companies/${cc}`).data();
      expect(bonusDoc2.remaining).toBe(0);
      expect(bonusDoc2.status).toBe('DEPLETED');
      expect(paidDoc2.remaining).toBe(70);
      expect(companyDoc2.ai_token_balance).toBe(70);

      // Verify ledger document
      const ledgerDoc = db._getDoc(`Companies/${cc}/CoinTransactions/${res2.ledgerId}`).data();
      expect(ledgerDoc.type).toBe('USAGE');
      expect(ledgerDoc.amount).toBe(-50);
      expect(ledgerDoc.balance_after).toBe(70);
      expect(ledgerDoc.allocations).toEqual(res2.allocations);
    });

    it('creates AiUsageLogs document when usage parameter is provided', async () => {
      await consumeTokens(db, cc, {
        amount: 10, type: 'USAGE', description: '카드 OCR', uid: 'u1',
        usage: { feature: 'card_ocr', meta: { docId: 'doc123' } },
      });
      const dump = db.dump();
      const usagePaths = Array.from(dump.keys()).filter((k) => k.includes('AiUsageLogs'));
      expect(usagePaths.length).toBe(1);
      const usageDoc = dump.get(usagePaths[0]);
      expect(usageDoc.feature).toBe('card_ocr');
      expect(usageDoc.tokens).toBe(10);
      expect(usageDoc.uid).toBe('u1');
      expect(usageDoc.meta.docId).toBe('doc123');
    });

    it('throws INSUFFICIENT_TOKENS and writes 0 changes when balance is insufficient', async () => {
      await expect(
        consumeTokens(db, cc, { amount: 200, type: 'USAGE', description: '초과 사용' })
      ).rejects.toThrowError('INSUFFICIENT_TOKENS');

      const companyDoc = db._getDoc(`Companies/${cc}`).data();
      expect(companyDoc.ai_token_balance).toBe(130);
      const ledgerKeys = Array.from(db.dump().keys()).filter((k) => k.includes('CoinTransactions'));
      expect(ledgerKeys.length).toBe(0);
    });
  });

  describe('legacy mode (no token_lots_migrated_at)', () => {
    it('initializes missing ai_token_balance to 10000 default (10000 - 10 = 9990)', async () => {
      db._setDoc(`Companies/NEW_CORP`, { company_code: 'NEW_CORP' }); // no balance field
      const res = await consumeTokens(db, 'NEW_CORP', {
        amount: 10, type: 'USAGE', description: '최초 OCR', uid: 'u1',
      });
      expect(res.balanceAfter).toBe(9990);
      expect(res.allocations).toEqual([]);

      const comp = db._getDoc(`Companies/NEW_CORP`).data();
      expect(comp.ai_token_balance).toBe(9990);

      const ledger = db._getDoc(`Companies/NEW_CORP/CoinTransactions/${res.ledgerId}`).data();
      expect(ledger.legacy).toBe(true);
      expect(ledger.amount).toBe(-10);
      expect(ledger.balance_after).toBe(9990);
    });

    it('throws INSUFFICIENT_TOKENS for negative balance (-10)', async () => {
      db._setDoc(`Companies/NEG_CORP`, { company_code: 'NEG_CORP', ai_token_balance: -10 });
      await expect(
        consumeTokens(db, 'NEG_CORP', { amount: 10, type: 'USAGE', description: '차감 시도' })
      ).rejects.toThrowError('INSUFFICIENT_TOKENS');

      const comp = db._getDoc(`Companies/NEG_CORP`).data();
      expect(comp.ai_token_balance).toBe(-10);
    });
  });

  describe('error handling', () => {
    it('throws COMPANY_NOT_FOUND when company does not exist', async () => {
      await expect(
        consumeTokens(db, 'NON_EXISTENT', { amount: 10, type: 'USAGE', description: 'test' })
      ).rejects.toThrowError('COMPANY_NOT_FOUND');
    });

    it('throws INVALID_AMOUNT for invalid amount', async () => {
      db._setDoc(`Companies/${cc}`, { company_code: cc, ai_token_balance: 100 });
      await expect(
        consumeTokens(db, cc, { amount: -5, type: 'USAGE', description: 'test' })
      ).rejects.toThrowError('INVALID_AMOUNT');
    });
  });
});
