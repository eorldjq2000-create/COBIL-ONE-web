import { describe, it, expect } from 'vitest';
import { applyCancelOutcome } from './parcelCancelApply';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';

function assertNoUndef(o: any): void {
  if (o === undefined) throw new Error('undef');
  if (o && typeof o === 'object') {
    for (const [, v] of Object.entries(o)) {
      if (v === undefined) throw new Error('undef');
      if (typeof v === 'object') assertNoUndef(v);
    }
  }
}

function createMockDb(custom: Record<string, any> = {}) {
  const store = new Map<string, any>([
    ['Companies/CO01/Shipments/sh1', {
      order_status: 'READY', status: 'READY', parcel_issue_pending: 1,
      waybills: [{ tracking_number: 'TRACK123', carrier_code: 'CJ', boxes: 1, issued_via: 'epost' }], ...custom.shipment,
    }],
    ['Companies/CO01/CarrierContracts/CJ', {
      active: true, approval: 'APPROVED', issuer: 'goodsflow', in_flight: 1, contract_code: 'MOCK-OK', ...custom.contract,
    }],
    ['Companies/CO01/System_Idempotency_Logs/parcel_issue_op1', {
      state: 'PENDING', issue_ids: ['iss1'], response: { results: [], shipment: { waybills: [] } },
    }],
    ['Companies/CO01/System_Idempotency_Logs/parcel_cancel_cop1', { state: 'PENDING', issue_ids: ['iss1'], response: {} }],
    ['Companies/CO01/UsageMonthly/202610', { waybill_issue: { count: 1, succeeded: 1 } }],
    ['Companies/CO01/WaybillIssues/iss1', {
      state: 'CANCEL_PENDING', tracking_number: 'TRACK123', carrier_code: 'CJ', shipment_id: 'sh1',
      op_key: 'op1', cancel_op_key: 'cop1', usage_month: '202610', ...custom.issue,
    }],
  ]);

  const makeRef = (p: string): any => ({
    path: p, id: p.split('/').pop() || '',
    get: async () => ({ id: p.split('/').pop() || '', exists: store.has(p), data: () => store.get(p) || {} }),
    collection: (sub: string) => ({ doc: (id: string) => makeRef(`${p}/${sub}/${id}`) }),
  });

  return {
    store, collection: (col: string) => ({ doc: (id: string) => makeRef(`${col}/${id}`) }), doc: (p: string) => makeRef(p),
    runTransaction: async (fn: any) => fn(new StrictTransaction({
      get: async (r: any) => {
        const p = r?.path || r;
        if (typeof p !== 'string') return { exists: false, docs: [], data: () => ({}) };
        return { id: p.split('/').pop() || '', exists: store.has(p), docs: [], data: () => store.get(p) || {} };
      },
      set: (r: any, d: any, o?: any) => { assertNoUndef(d); store.set(r?.path || r, o?.merge ? { ...(store.get(r?.path || r) || {}), ...d } : d); },
      update: (r: any, d: any) => { assertNoUndef(d); store.set(r?.path || r, { ...(store.get(r?.path || r) || {}), ...d }); },
    })),
  };
}

describe('parcelCancelApply', () => {
  const actor = { uid: 'u1', company_code: 'CO01' };

  it('CANCELED outcome: removes waybill, decrements counters, cancels issue', async () => {
    const db = createMockDb();
    const res = await applyCancelOutcome(db, actor, { cc: 'CO01', issueId: 'iss1', outcome: 'CANCELED', nowMs: 5000, transitionActor: 'CANCEL' });
    expect(res).toEqual({ state: 'CANCELED', transitioned: true });

    const issue = db.store.get('Companies/CO01/WaybillIssues/iss1');
    expect(issue.state).toBe('CANCELED');
    expect(issue.canceled_at).toBe(5000);

    const ship = db.store.get('Companies/CO01/Shipments/sh1');
    expect(ship.parcel_issue_pending).toBe(0);
    expect(ship.waybills).toEqual([]);

    const contract = db.store.get('Companies/CO01/CarrierContracts/CJ');
    expect(contract.in_flight).toBe(0);

    const cancelLog = db.store.get('Companies/CO01/System_Idempotency_Logs/parcel_cancel_cop1');
    expect(cancelLog.state).toBe('DONE');
    expect(cancelLog.response).toEqual({ state: 'CANCELED' });
  });

  it('REJECTED outcome: restores ISSUED state, sets cancel_rejected_code, decrements counters', async () => {
    const db = createMockDb();
    const res = await applyCancelOutcome(db, actor, { cc: 'CO01', issueId: 'iss1', outcome: 'REJECTED', rejectCode: 'ALREADY_PICKED_UP', nowMs: 5000, transitionActor: 'CANCEL' });
    expect(res).toMatchObject({ state: 'ISSUED', status: 409, code: 'CANCEL_REJECTED', reason_code: 'ALREADY_PICKED_UP', transitioned: true });

    const issue = db.store.get('Companies/CO01/WaybillIssues/iss1');
    expect(issue.state).toBe('ISSUED');
    expect(issue.cancel_rejected_code).toBe('ALREADY_PICKED_UP');

    const ship = db.store.get('Companies/CO01/Shipments/sh1');
    expect(ship.parcel_issue_pending).toBe(0);
    expect(ship.waybills.length).toBe(1);

    const cancelLog = db.store.get('Companies/CO01/System_Idempotency_Logs/parcel_cancel_cop1');
    expect(cancelLog.state).toBe('DONE');
    expect(cancelLog.response).toEqual({ status: 409, code: 'CANCEL_REJECTED', reason_code: 'ALREADY_PICKED_UP' });
  });

  it('ALIVE outcome: restores ISSUED state without rejection code', async () => {
    const db = createMockDb();
    const res = await applyCancelOutcome(db, actor, { cc: 'CO01', issueId: 'iss1', outcome: 'ALIVE', nowMs: 5000, transitionActor: 'RESOLVE' });
    expect(res).toEqual({ state: 'ISSUED', tracking_number: 'TRACK123', transitioned: true });
    expect(db.store.get('Companies/CO01/WaybillIssues/iss1').state).toBe('ISSUED');
    expect(db.store.get('Companies/CO01/System_Idempotency_Logs/parcel_cancel_cop1').response).toEqual({ state: 'ISSUED' });
  });

  it('Non-CANCEL_PENDING issue: writes 0 and returns current state', async () => {
    const db = createMockDb({ issue: { state: 'ISSUED' } });
    const sizeBefore = db.store.size;
    const res = await applyCancelOutcome(db, actor, { cc: 'CO01', issueId: 'iss1', outcome: 'CANCELED', nowMs: 5000, transitionActor: 'CANCEL' });
    expect(res).toEqual({ state: 'ISSUED', tracking_number: 'TRACK123', reason_code: undefined, transitioned: false });
    expect(db.store.size).toBe(sizeBefore);
  });

  it('요금 켬 환불: charged_coins > 0 시 코인 환불 및 succeeded -1', async () => {
    const db = createMockDb({ issue: { charged_coins: 100, coin_ledger_id: 'c1' } });
    db.store.set('Companies/CO01/System_Idempotency_Logs/usage_waybill_issue_iss1', {
      charge: { coins: 100, units: 1, charged_units: 1, coins_per_unit: 100, month: '202610' },
    });
    db.store.set('Companies/CO01/CoinTransactions/c1', { status: 'COMPLETED', amount: -100 });
    const res = await applyCancelOutcome(db, actor, { cc: 'CO01', issueId: 'iss1', outcome: 'CANCELED', nowMs: 5000, transitionActor: 'CANCEL' });
    expect(res.state).toBe('CANCELED');
    const uLog = db.store.get('Companies/CO01/System_Idempotency_Logs/usage_waybill_issue_iss1');
    expect(uLog.charge.refunded).toBe(true);
  });
});
