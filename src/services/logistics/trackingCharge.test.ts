import { describe, it, expect, beforeEach } from 'vitest';
import { createMockFirestore } from '../tokens/tokenTestFirestore';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { planTrackingCharge, refundTrackingCharge, makeTrackingUnitKey } from './trackingCharge';

describe('trackingCharge — planTrackingCharge and refundTrackingCharge', () => {
  let db: any;
  const cc = 'COMP_TRK';
  const uid = 'user_trk_1';
  const shipmentId = 'SHIP_CHARGE_1';

  beforeEach(() => {
    db = createMockFirestore();
    const origSetDoc = db._setDoc.bind(db);
    db._setDoc = (path: string, data: any, opts?: any) => {
      const target: Record<string, any> =
        opts?.merge && db._getDoc(path).exists ? db._getDoc(path).data() || {} : {};
      const resolve = (v: any, prev: any) =>
        v?.operand !== undefined ? (Number(prev) || 0) + Number(v.operand) : v;
      for (const [k, v] of Object.entries(data)) {
        if (v && typeof v === 'object' && !Array.isArray(v) && !('operand' in v) && !(v instanceof Date)) {
          target[k] = { ...target[k], ...v };
          for (const [sk, sv] of Object.entries(v as Record<string, any>)) {
            target[k][sk] = resolve(sv, target[k]?.[sk]);
          }
        } else {
          target[k] = resolve(v, target[k]);
        }
      }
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
      kind: 'PAID',
      source: 'PURCHASE',
      granted: 1000,
      remaining: 1000,
      status: 'ACTIVE',
      purchased_at: new Date('2026-09-01'),
      expires_at: new Date('2031-09-01'),
    });
    db._setDoc('SystemConfig/UsagePricing', {
      parcel_tracking: { charging_enabled: true, included_per_month: 10, coins_per_extra: 5 },
      parcel_tracking_manual: { charging_enabled: true, included_per_month: 10, coins_per_extra: 5 },
    });
  });

  const planCharge = (sId: string, newlyTracked: number, nowMs: number) =>
    db.runTransaction((t: any) => planTrackingCharge(t, db, { cc, uid, shipmentId: sId, newlyTracked, nowMs }));

  it('1. 경계 §11-1 549행: count 가 N-1, N, N+1 일 때 신규 송장 1건의 무료/유료 판정', async () => {
    const fixedNowMs = new Date('2026-10-10T14:30:00+09:00').getTime();

    // 1) count = 9 (N - 1), newlyTracked = 1 -> basis = 10 <= 10 -> FREE
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 9 } });
    const resNMinus1 = await planCharge('SHIP_N_MINUS_1', 1, fixedNowMs);
    expect(resNMinus1.mode).toBe('FREE');
    expect(resNMinus1.charged).toBe(false);
    expect(resNMinus1.coins).toBe(0);

    // 2) count = 10 (N), newlyTracked = 1 -> basis = 11 > 10 -> COIN (5코인)
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 10 } });
    const resN = await planCharge('SHIP_N', 1, fixedNowMs);
    expect(resN.mode).toBe('COIN');
    expect(resN.charged).toBe(true);
    expect(resN.coins).toBe(5);

    // 3) count = 11 (N + 1), newlyTracked = 1 -> basis = 12 > 10 -> COIN (5코인)
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 11 } });
    const resNPlus1 = await planCharge('SHIP_N_PLUS_1', 1, fixedNowMs);
    expect(resNPlus1.mode).toBe('COIN');
    expect(resNPlus1.charged).toBe(true);
    expect(resNPlus1.coins).toBe(5);
  });

  it('2. 같은 분 재조회 replay → 차감 0·업체 호출 0', async () => {
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 10 } });
    const minuteNowMs = new Date('2026-10-10T14:30:15+09:00').getTime();

    const res1 = await planCharge(shipmentId, 1, minuteNowMs);
    expect(res1.charged).toBe(true);
    expect(res1.mode).toBe('COIN');

    const sameMinuteLaterMs = new Date('2026-10-10T14:30:45+09:00').getTime();
    const res2 = await planCharge(shipmentId, 1, sameMinuteLaterMs);
    expect(res2.isReplay).toBe(true);
    expect(res2.charged).toBe(false);
    expect(res2.coins).toBe(0);
  });

  it('3. 잔액 부족 402 INSUFFICIENT_COINS 및 쓰기 0', async () => {
    db._setDoc(`Companies/${cc}`, { company_code: cc, token_lots_migrated_at: new Date('2026-09-01'), ai_token_balance: 0 });
    db._setDoc(`Companies/${cc}/TokenLots/lot_1`, {
      kind: 'PAID', source: 'PURCHASE', granted: 1000, remaining: 0, status: 'ACTIVE',
      purchased_at: new Date('2026-09-01'), expires_at: new Date('2031-09-01'),
    });
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 10 } });

    const nowMs = new Date('2026-10-10T15:00:00+09:00').getTime();
    const unitKey = makeTrackingUnitKey(cc, 'SHIP_NO_COIN', nowMs);

    await expect(planCharge('SHIP_NO_COIN', 1, nowMs)).rejects.toMatchObject({
      status: 402,
      code: 'INSUFFICIENT_COINS',
    });

    const logDoc = db._getDoc(`Companies/${cc}/System_Idempotency_Logs/usage_parcel_tracking_manual_${unitKey}`);
    expect(logDoc.exists).toBe(false);
  });

  it('4. 모두 UNKNOWN → 반환 1회, 두 번째 반환 0', async () => {
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 10 } });
    const nowMs = new Date('2026-10-10T15:10:00+09:00').getTime();

    const chargeRes = await planCharge('SHIP_REFUND', 1, nowMs);
    expect(chargeRes.charged).toBe(true);

    const refund1 = await refundTrackingCharge(db, { cc, unitKey: chargeRes.unitKey });
    expect(refund1.refunded).toBe(true);
    expect(refund1.coins).toBe(5);

    const refund2 = await refundTrackingCharge(db, { cc, unitKey: chargeRes.unitKey });
    expect(refund2.refunded).toBe(false);
    expect(refund2.coins).toBe(0);
  });

  it('5. 요금 꺼짐 (charging_enabled false) → 쓰기 0', async () => {
    db._setDoc('SystemConfig/UsagePricing', {
      parcel_tracking: { charging_enabled: false, included_per_month: 10, coins_per_extra: 5 },
      parcel_tracking_manual: { charging_enabled: false, included_per_month: 10, coins_per_extra: 5 },
    });
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 50 } });

    const nowMs = new Date('2026-10-10T16:00:00+09:00').getTime();
    const unitKey = makeTrackingUnitKey(cc, 'SHIP_OFF', nowMs);

    const res = await planCharge('SHIP_OFF', 1, nowMs);
    expect(res.mode).toBe('FREE');
    expect(res.charged).toBe(false);
    expect(res.coins).toBe(0);

    const logDoc = db._getDoc(`Companies/${cc}/System_Idempotency_Logs/usage_parcel_tracking_manual_${unitKey}`);
    expect(logDoc.exists).toBe(false);
  });
});
