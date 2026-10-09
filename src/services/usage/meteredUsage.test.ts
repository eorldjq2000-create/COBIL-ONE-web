import { describe, it, expect, beforeEach } from 'vitest';
import { createMockFirestore } from '../tokens/tokenTestFirestore';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import {
  readUsageState,
  writeReserveUsage,
  reserveUsage,
  refundUsage,
} from './meteredUsage';

describe('meteredUsage service (Conditions 1, 2, 3, 6, 7, 8, 9)', () => {
  let db: any;
  const cc = 'CORP_METERED';
  const uid = 'usr_1';

  beforeEach(() => {
    db = createMockFirestore();

    const origSetDoc = db._setDoc.bind(db);
    db._setDoc = (path: string, data: any, opts?: any) => {
      const target: Record<string, any> = opts?.merge && db._getDoc(path).exists ? (db._getDoc(path).data() || {}) : {};
      const resolveVal = (val: any, prev: any) => {
        if (!val) return val;
        if (val.operand !== undefined || val.type === 'increment') {
          const num = typeof val.operand === 'number' ? val.operand : (typeof val.value === 'number' ? val.value : 0);
          return (typeof prev === 'number' ? prev : 0) + num;
        }
        if (val.type === 'serverTimestamp') return new Date();
        return val;
      };

      const mergeDeep = (dest: Record<string, any>, src: Record<string, any>) => {
        for (const [k, v] of Object.entries(src)) {
          if (k.includes('.')) {
            const [p1, p2] = k.split('.');
            dest[p1] = dest[p1] || {};
            dest[p1][p2] = resolveVal(v, dest[p1][p2]);
          } else if (
            v &&
            typeof v === 'object' &&
            !Array.isArray(v) &&
            v.operand === undefined &&
            v.type !== 'increment' &&
            v.type !== 'serverTimestamp' &&
            !(v instanceof Date)
          ) {
            dest[k] = dest[k] || {};
            mergeDeep(dest[k], v);
          } else {
            dest[k] = resolveVal(v, dest[k]);
          }
        }
      };

      mergeDeep(target, data);
      origSetDoc(path, target, { merge: true });
    };

    let txQueue = Promise.resolve();
    const rawRunTx = db.runTransaction.bind(db);
    db.runTransaction = (cb: any) => {
      const next = txQueue.then(() => rawRunTx((t: any) => cb(createStrictTx(t))));
      txQueue = next.catch(() => {});
      return next;
    };

    db._setDoc(`Companies/${cc}`, {
      company_code: cc,
      token_lots_migrated_at: new Date('2026-09-01'),
      ai_token_balance: 1000,
    });
    db._setDoc(`Companies/${cc}/TokenLots/lot_1`, {
      kind: 'PAID', source: 'PURCHASE', granted: 1000, remaining: 1000,
      status: 'ACTIVE', purchased_at: new Date('2026-09-01'), expires_at: new Date('2031-09-01'),
    });
    db._setDoc('SystemConfig/UsagePricing', {
      waybill_issue: { charging_enabled: true, included_per_month: 10, coins_per_extra: 5 },
      doc_ai_convert: { charging_enabled: true, included_per_month: 0, coins_per_extra: 2 },
      trade_doc: { charging_enabled: true, coins_per_doc: 10, page_limit: 20, extra_page_coins: 1, free_trial_docs: 10 },
    });
    db._setDoc(`Companies/${cc}/Settings/UsageTrials`, { trade_doc_used: 9 });
  });

  it('1. StrictTransaction enforces reads before writes; mutation fails (Condition 1)', async () => {
    await db.runTransaction(async (t: any) => {
      const state = await readUsageState(t, db, { cc, feature: 'waybill_issue', unitKey: 'u_strict', uid });
      writeReserveUsage(t, db, state, { cc, feature: 'waybill_issue', unitKey: 'u_strict', uid });
    });

    await expect(db.runTransaction(async (t: any) => {
      t.set(db.collection('Companies').doc(cc), { dummy: 1 }, { merge: true });
      await t.get(db.collection('Companies').doc(cc));
    })).rejects.toThrow('reads before writes');
  });

  it('2. Same unitKey yields replay: true and zero write/coin deduction (Condition 2)', async () => {
    const r1 = await reserveUsage(db, { cc, feature: 'waybill_issue', unitKey: 'u_replay', uid });
    expect(r1.replay).toBe(false);
    expect(r1.mode).toBe('INCLUDED');

    const balAfterR1 = db._getDoc(`Companies/${cc}`).data().ai_token_balance;
    const r2 = await reserveUsage(db, { cc, feature: 'waybill_issue', unitKey: 'u_replay', uid });
    expect(r2.replay).toBe(true);
    expect(r2.mode).toBe('INCLUDED');
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(balAfterR1);
  });

  it('3. Double refund writes 0 on 2nd call & refunds reserved month (Condition 3)', async () => {
    const endOfOct = new Date('2026-10-31T23:59:00+09:00');

    await reserveUsage(db, { cc, feature: 'waybill_issue', unitKey: 'u_cross_month', uid, units: 15, now: endOfOct });
    const octDoc = db._getDoc(`Companies/${cc}/UsageMonthly/202610`).data();
    expect(octDoc.waybill_issue.count).toBe(15);
    expect(octDoc.waybill_issue.coins).toBe(25); // 10 included, 5 charged * 5 coins = 25

    const ref1 = await refundUsage(db, { cc, feature: 'waybill_issue', unitKey: 'u_cross_month' }, { uid });
    expect(ref1.refunded).toBe(true);
    expect(ref1.coins).toBe(25);

    const octDocAfter = db._getDoc(`Companies/${cc}/UsageMonthly/202610`).data();
    expect(octDocAfter.waybill_issue.refunded).toBe(15);
    expect(octDocAfter.waybill_issue.coins).toBe(0);
    expect(db._getDoc(`Companies/${cc}/UsageMonthly/202611`).exists).toBe(false);

    const ref2 = await refundUsage(db, { cc, feature: 'waybill_issue', unitKey: 'u_cross_month' }, { uid });
    expect(ref2.refunded).toBe(false);
    expect(ref2.coins).toBe(0);
  });

  it('6. INSUFFICIENT_TOKENS throws and performs zero writes (Condition 6)', async () => {
    db._setDoc(`Companies/${cc}`, { company_code: cc, token_lots_migrated_at: new Date(), ai_token_balance: 10 });
    db._setDoc(`Companies/${cc}/TokenLots/lot_1`, { kind: 'PAID', remaining: 10, status: 'ACTIVE' });

    await expect(
      reserveUsage(db, { cc, feature: 'waybill_issue', unitKey: 'u_broke', uid, units: 20 })
    ).rejects.toThrow('INSUFFICIENT_TOKENS');

    expect(db._getDoc(`Companies/${cc}/System_Idempotency_Logs/usage_waybill_issue_u_broke`).exists).toBe(false);
  });

  it('7. doc_ai_convert requires consent, reserve 300 then settle 120 (Condition 7)', async () => {
    const unconsented = await reserveUsage(db, { cc, feature: 'doc_ai_convert', unitKey: 'u_doc1', uid, units: 300, consent: false });
    expect(unconsented.mode).toBe('NEEDS_CONSENT');
    expect(db._getDoc(`Companies/${cc}/System_Idempotency_Logs/usage_doc_ai_convert_u_doc1`).exists).toBe(false);

    const reserved = await reserveUsage(db, { cc, feature: 'doc_ai_convert', unitKey: 'u_doc1', uid, units: 300, consent: true });
    expect(reserved.mode).toBe('COIN');
    expect(reserved.coins).toBe(600); // 300 * 2
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(400);

    const settled = await refundUsage(db, { cc, feature: 'doc_ai_convert', unitKey: 'u_doc1' }, { releaseUnits: 180 });
    expect(settled.refunded).toBe(true);
    expect(settled.coins).toBe(360); // 180 * 2
    expect(db._getDoc(`Companies/${cc}`).data().ai_token_balance).toBe(760); // 1000 - 240
  });

  it('8. trade_doc concurrent trial conflict awards only one TRIAL (Condition 8)', async () => {
    const [resA, resB] = await Promise.all([
      reserveUsage(db, { cc, feature: 'trade_doc', unitKey: 'u_td_a', uid }),
      reserveUsage(db, { cc, feature: 'trade_doc', unitKey: 'u_td_b', uid }),
    ]);

    const modes = [resA.mode, resB.mode].sort();
    expect(modes).toEqual(['COIN', 'TRIAL']);
    expect(db._getDoc(`Companies/${cc}/Settings/UsageTrials`).data().trade_doc_used).toBe(10);
  });

  it('9. Verifies ledger type USAGE, month format YYYYMM, slash rejection (Condition 9)', async () => {
    const res = await reserveUsage(db, { cc, feature: 'waybill_issue', unitKey: 'u_ledger_check', uid, units: 11 });
    expect(res.ledgerId).toBeTruthy();

    const ledgerDoc = db._getDoc(`Companies/${cc}/CoinTransactions/${res.ledgerId}`).data();
    expect(ledgerDoc.type).toBe('USAGE');
    expect(ledgerDoc.description).toBe('택배 운송장 발행');

    expect(res.month).toMatch(/^\d{6}$/);
    expect(res.month).not.toContain('-');

    await expect(reserveUsage(db, { cc, feature: 'waybill_issue', unitKey: 'bad/key', uid })).rejects.toThrow('USAGE_KEY_INVALID');
  });
});
