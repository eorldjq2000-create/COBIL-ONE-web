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
      order_status: 'READY',
      status: 'READY',
      parcel_issue_pending: 1,
      waybills: [{ tracking_number: 'TRACK_ORPHAN', carrier_code: 'CJ', boxes: 1, issued_via: 'epost' }],
      ...custom.shipment,
    }],
    ['Companies/CO01/CarrierContracts/CJ', {
      active: true,
      approval: 'APPROVED',
      issuer: 'goodsflow',
      in_flight: 1,
      contract_code: 'MOCK-OK',
      ...custom.contract,
    }],
    ['Companies/CO01/System_Idempotency_Logs/parcel_issue_op1', {
      state: 'PENDING',
      issue_ids: ['iss_orphan'],
      response: { results: [], shipment: { waybills: [] } },
    }],
    ['Companies/CO01/System_Idempotency_Logs/usage_waybill_issue_iss_orphan', {
      charge: { mode: 'COIN', coins: 10, units: 1, charged_units: 1, refunded: false, month: '202610' },
      ...custom.usageLog,
    }],
    ['Companies/CO01/UsageMonthly/202610', {
      waybill_issue: { count: 1, succeeded: 1 },
      ...custom.usageMonthly,
    }],
    ['Companies/CO01/WaybillIssues/iss_orphan', {
      state: 'ORPHAN',
      tracking_number: 'TRACK_ORPHAN',
      carrier_code: 'CJ',
      shipment_id: 'sh1',
      op_key: 'op1',
      charged_coins: 10,
      coin_ledger_id: 'led_1',
      usage_month: '202610',
      ...custom.issue,
    }],
  ]);

  const makeRef = (p: string): any => ({
    path: p,
    id: p.split('/').pop() || '',
    get: async () => ({ id: p.split('/').pop() || '', exists: store.has(p), data: () => store.get(p) || {} }),
    collection: (sub: string) => ({ doc: (id: string) => makeRef(`${p}/${sub}/${id}`) }),
  });

  return {
    store,
    collection: (col: string) => ({ doc: (id: string) => makeRef(`${col}/${id}`) }),
    doc: (p: string) => makeRef(p),
    runTransaction: async (fn: any) => fn(new StrictTransaction({
      get: async (r: any) => {
        const p = r?.path || r;
        if (typeof p !== 'string') return { exists: false, docs: [], data: () => ({}) };
        return { id: p.split('/').pop() || '', exists: store.has(p), docs: [], data: () => store.get(p) || {} };
      },
      set: (r: any, d: any, o?: any) => {
        assertNoUndef(d);
        store.set(r?.path || r, o?.merge ? { ...(store.get(r?.path || r) || {}), ...d } : d);
      },
      update: (r: any, d: any) => {
        assertNoUndef(d);
        store.set(r?.path || r, { ...(store.get(r?.path || r) || {}), ...d });
      },
    })),
  };
}

describe('parcelCancelApply orphan tests', () => {
  const actor = { uid: 'system:parcel-cron', company_code: 'CO01' };

  it('ORPHAN + CRON + CANCELED -> CANCELED, 코인 반환 1회, succeeded -1', async () => {
    const db = createMockDb();
    const res = await applyCancelOutcome(db, actor, {
      cc: 'CO01',
      issueId: 'iss_orphan',
      outcome: 'CANCELED',
      nowMs: 6000,
      transitionActor: 'CRON',
    });

    expect(res).toEqual({ state: 'CANCELED', transitioned: true });

    const issue = db.store.get('Companies/CO01/WaybillIssues/iss_orphan');
    expect(issue.state).toBe('CANCELED');
    expect(issue.canceled_at).toBe(6000);

    const ship = db.store.get('Companies/CO01/Shipments/sh1');
    expect(ship.parcel_issue_pending).toBe(0);
    expect(ship.waybills).toEqual([]);

    const contract = db.store.get('Companies/CO01/CarrierContracts/CJ');
    expect(contract.in_flight).toBe(0);

    const usageLog = db.store.get('Companies/CO01/System_Idempotency_Logs/usage_waybill_issue_iss_orphan');
    expect(usageLog.charge.refunded).toBe(true);

    const usageMonthly = db.store.get('Companies/CO01/UsageMonthly/202610');
    const succVal = usageMonthly?.waybill_issue?.succeeded;
    const operand = succVal?.operand !== undefined ? succVal.operand : succVal;
    expect(operand).toBe(-1);
  });

  it('같은 호출 두 번 -> 두 번째 transitioned:false, 반환 0', async () => {
    const db = createMockDb();
    const res1 = await applyCancelOutcome(db, actor, {
      cc: 'CO01',
      issueId: 'iss_orphan',
      outcome: 'CANCELED',
      nowMs: 6000,
      transitionActor: 'CRON',
    });
    expect(res1).toEqual({ state: 'CANCELED', transitioned: true });

    const res2 = await applyCancelOutcome(db, actor, {
      cc: 'CO01',
      issueId: 'iss_orphan',
      outcome: 'CANCELED',
      nowMs: 7000,
      transitionActor: 'CRON',
    });
    expect(res2).toMatchObject({ state: 'CANCELED', transitioned: false });
  });

  it('ORPHAN + 사람 실행자(CANCEL) -> 조기 반환, 쓰기 0', async () => {
    const db = createMockDb();
    const humanActor = { uid: 'u_human', company_code: 'CO01' };
    const res = await applyCancelOutcome(db, humanActor, {
      cc: 'CO01',
      issueId: 'iss_orphan',
      outcome: 'CANCELED',
      nowMs: 6000,
      transitionActor: 'CANCEL',
    });

    expect(res).toMatchObject({ state: 'ORPHAN', transitioned: false });
    const issue = db.store.get('Companies/CO01/WaybillIssues/iss_orphan');
    expect(issue.state).toBe('ORPHAN');
    expect(issue.canceled_at).toBeUndefined();
  });

  it('ORPHAN + CRON + ALIVE -> 조기 반환, 쓰기 0', async () => {
    const db = createMockDb();
    const res = await applyCancelOutcome(db, actor, {
      cc: 'CO01',
      issueId: 'iss_orphan',
      outcome: 'ALIVE',
      nowMs: 6000,
      transitionActor: 'CRON',
    });

    expect(res).toMatchObject({ state: 'ORPHAN', transitioned: false });
    const issue = db.store.get('Companies/CO01/WaybillIssues/iss_orphan');
    expect(issue.state).toBe('ORPHAN');
  });

  it('출하에 송장 번호 없음 -> 삭제 건너뜀, 나머지 처리 정상', async () => {
    const db = createMockDb({
      shipment: {
        waybills: [{ tracking_number: 'OTHER_TRACK', carrier_code: 'CJ', boxes: 1 }],
      },
    });

    const res = await applyCancelOutcome(db, actor, {
      cc: 'CO01',
      issueId: 'iss_orphan',
      outcome: 'CANCELED',
      nowMs: 6000,
      transitionActor: 'CRON',
    });

    expect(res).toEqual({ state: 'CANCELED', transitioned: true });

    const ship = db.store.get('Companies/CO01/Shipments/sh1');
    expect(ship.waybills).toEqual([{ tracking_number: 'OTHER_TRACK', carrier_code: 'CJ', boxes: 1 }]);
    expect(ship.parcel_issue_pending).toBe(0);

    const issue = db.store.get('Companies/CO01/WaybillIssues/iss_orphan');
    expect(issue.state).toBe('CANCELED');
  });
});
