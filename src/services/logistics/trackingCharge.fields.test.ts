import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createMockFirestore } from '../tokens/tokenTestFirestore';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { executeTrackingRefresh } from './trackingCharge';

vi.mock('@/lib/logistics/parcelRateLimit', () => ({
  checkParcelRequestLimit: vi.fn(async () => ({ ok: true })),
}));

describe('trackingCharge.fields — executeTrackingRefresh response enrichment', () => {
  let db: any;
  const cc = 'COMP_TRK';
  const uid = 'user_trk_1';
  const shipmentId = 'SHIP_CHARGE_1';
  const fixedNowMs = new Date('2026-10-10T14:30:00+09:00').getTime();
  const defaultAdapter = { mode: 'api', track: async () => ({ status: 'IN_TRANSIT', status_text: '이동중' }) };

  beforeEach(() => {
    db = createMockFirestore();
    const origSetDoc = db._setDoc.bind(db);
    db._setDoc = (path: string, data: any, opts?: any) => {
      const target = opts?.merge && db._getDoc(path).exists ? db._getDoc(path).data() || {} : {};
      const resolve = (v: any, prev: any) => (v?.operand !== undefined ? (Number(prev) || 0) + Number(v.operand) : v);
      for (const [k, v] of Object.entries(data)) {
        if (v && typeof v === 'object' && !Array.isArray(v) && !('operand' in v) && !(v instanceof Date)) {
          const prevSub = target[k] || {};
          target[k] = { ...prevSub };
          for (const [sk, sv] of Object.entries(v as Record<string, any>)) target[k][sk] = resolve(sv, prevSub[sk]);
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

    db._setDoc(`Companies/${cc}`, { company_code: cc, token_lots_migrated_at: new Date('2026-09-01'), ai_token_balance: 1000 });
    db._setDoc(`Companies/${cc}/TokenLots/lot_1`, {
      kind: 'PAID', source: 'PURCHASE', granted: 1000, remaining: 1000, status: 'ACTIVE',
      purchased_at: new Date('2026-09-01'), expires_at: new Date('2031-09-01'),
    });
    db._setDoc('SystemConfig/UsagePricing', {
      parcel_tracking: { charging_enabled: true, included_per_month: 10, coins_per_extra: 5 },
      parcel_tracking_manual: { charging_enabled: true, included_per_month: 10, coins_per_extra: 5 },
    });
  });

  const seed = (sId: string, waybills: any[]) =>
    db._setDoc(`Companies/${cc}/Shipments/${sId}`, { shipment_id: sId, tracking_source: 'api', tracking_status: 'READY', waybills });

  const run = (sId: string, waybills: any[], adapter: any = defaultAdapter, now = fixedNowMs) =>
    executeTrackingRefresh(db, {
      cc, uid, shipmentId: sId, existingWaybills: waybills,
      shipData: { tracking_source: 'api', tracking_status: 'READY' }, adapter, nowMs: now,
    });

  it('(a) returns charged_coins 0 and fair_use when lookup is within included units', async () => {
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 5 } });
    const waybills = [{ tracking_number: '111', carrier_id: 'cj', tracked_month: '2026-09' }];
    seed(shipmentId, waybills);
    const res = await run(shipmentId, waybills);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.charged_coins).toBe(0);
    expect(json.fair_use).toEqual({ count: 6, limit: 10 });
  });

  it('(b) tests boundary N-1, N, N+1: free at N-1 and charged at N, N+1', async () => {
    const waybills = [{ tracking_number: '111', carrier_id: 'cj', tracked_month: '2026-09' }];

    seed(`${shipmentId}_b1`, waybills);
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 9 } });
    const json1 = await (await run(`${shipmentId}_b1`, waybills)).json();
    expect(json1.charged_coins).toBe(0);
    expect(json1.fair_use).toEqual({ count: 10, limit: 10 });

    seed(`${shipmentId}_b2`, waybills);
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 10 } });
    const tokenBefore = db._getDoc(`Companies/${cc}`).data()?.ai_token_balance;
    const json2 = await (await run(`${shipmentId}_b2`, waybills)).json();
    expect(json2.charged_coins).toBe(5);
    expect(json2.fair_use).toEqual({ count: 11, limit: 10 });
    expect(tokenBefore - db._getDoc(`Companies/${cc}`).data()?.ai_token_balance).toBe(5);

    seed(`${shipmentId}_b3`, waybills);
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 11 } });
    const json3 = await (await run(`${shipmentId}_b3`, waybills)).json();
    expect(json3.charged_coins).toBe(5);
    expect(json3.fair_use).toEqual({ count: 12, limit: 10 });
  });

  it('(c) refunds coin charge when all waybills return UNKNOWN', async () => {
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 10 } });
    const waybills = [{ tracking_number: '111', carrier_id: 'cj', tracked_month: '2026-09' }];
    seed(shipmentId, waybills);
    const unkAdapter = { mode: 'api', track: async () => ({ status: 'UNKNOWN', status_text: '미확인' }) };
    const tokenBefore = db._getDoc(`Companies/${cc}`).data()?.ai_token_balance;
    const json = await (await run(shipmentId, waybills, unkAdapter)).json();
    expect(json.charged_coins).toBe(0);
    expect(db._getDoc(`Companies/${cc}`).data()?.ai_token_balance).toBe(tokenBefore);
  });

  it('(d) handles replay within the same minute: charged_coins 0 and limit null', async () => {
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 10 } });
    const waybills = [{ tracking_number: '111', carrier_id: 'cj', tracked_month: '2026-09' }];
    seed(shipmentId, waybills);
    await run(shipmentId, waybills);
    const jsonReplay = await (await run(shipmentId, waybills, defaultAdapter, fixedNowMs + 1000)).json();
    expect(jsonReplay.charged_coins).toBe(0);
    expect(jsonReplay.fair_use).toEqual({ count: 12, limit: null });
  });

  it('(e) returns charged_coins 0, fair_use.limit null, fair_use.count=basis when charging is disabled', async () => {
    db._setDoc('SystemConfig/UsagePricing', { parcel_tracking: { charging_enabled: false }, parcel_tracking_manual: { charging_enabled: false } });
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 20 } });
    const waybills = [{ tracking_number: '111', carrier_id: 'cj', tracked_month: '2026-09' }];
    seed(shipmentId, waybills);
    const json = await (await run(shipmentId, waybills)).json();
    expect(json.charged_coins).toBe(0);
    expect(json.fair_use).toEqual({ count: 21, limit: null });
  });

  it('(f) handles variations: missing month doc, already tracked this month, missing pricing doc', async () => {
    const waybills1 = [{ tracking_number: '111', carrier_id: 'cj', tracked_month: '2026-09' }];
    seed(`${shipmentId}_v1`, waybills1);
    const json1 = await (await run(`${shipmentId}_v1`, waybills1)).json();
    expect(json1.charged_coins).toBe(0);
    expect(json1.fair_use).toEqual({ count: 1, limit: 10 });

    seed(`${shipmentId}_v2`, [{ tracking_number: '111', carrier_id: 'cj', tracked_month: '2026-10' }]);
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 5 } });
    const json2 = await (await run(`${shipmentId}_v2`, [{ tracking_number: '111', carrier_id: 'cj', tracked_month: '2026-10' }])).json();
    expect(json2.charged_coins).toBe(0);
    expect(json2.fair_use).toEqual({ count: 5, limit: 10 });

    seed(`${shipmentId}_v3`, waybills1);
    (db as any).docs.delete('SystemConfig/UsagePricing');
    const json3 = await (await run(`${shipmentId}_v3`, waybills1)).json();
    expect(json3.charged_coins).toBe(0);
    expect(json3.fair_use).toEqual({ count: 6, limit: null });
  });

  it('(g) returns 402 with no charged_coins key and 0 adapter calls when balance is insufficient', async () => {
    db._setDoc(`Companies/${cc}`, { company_code: cc, ai_token_balance: 0 });
    db._setDoc(`Companies/${cc}/TokenLots/lot_1`, { remaining: 0, status: 'EXHAUSTED' });
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 10 } });
    const waybills = [{ tracking_number: '111', carrier_id: 'cj', tracked_month: '2026-09' }];
    seed(shipmentId, waybills);
    const adapterTrackSpy = vi.fn();
    const res = await run(shipmentId, waybills, { mode: 'api', track: adapterTrackSpy });
    expect(res.status).toBe(402);
    expect('charged_coins' in (await res.json())).toBe(false);
    expect(adapterTrackSpy).not.toHaveBeenCalled();
  });

  it('(h) response JSON does not contain undefined, unitKey, or ledger strings', async () => {
    db._setDoc(`Companies/${cc}/UsageMonthly/202610`, { parcel_tracking: { count: 5 } });
    const waybills = [{ tracking_number: '111', carrier_id: 'cj', tracked_month: '2026-09' }];
    seed(shipmentId, waybills);
    const text = await (await run(shipmentId, waybills)).text();
    expect(text).not.toContain('undefined');
    expect(text).not.toContain('unitKey');
    expect(text).not.toContain('ledger');
  });
});
