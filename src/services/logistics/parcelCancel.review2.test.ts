import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach } from 'vitest';
import { cancelIssue } from './parcelCancel';
import { applyCancelOutcome } from './parcelCancelApply';
import { resolveCancelPending } from './parcelResolveCancel';
import { reserveIssue } from './parcelIssueReserve';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import { resetMockStorage } from '@/lib/logistics/issue/mockIssuer';

function assertNoUndef(o: any): void {
  if (o === undefined) throw new Error('undef');
  if (o && typeof o === 'object') {
    for (const [, v] of Object.entries(o)) {
      if (v === undefined) throw new Error('undef');
      if (typeof v === 'object') assertNoUndef(v);
    }
  }
}

function createStrictDb(custom: Record<string, any> = {}) {
  const store = new Map<string, any>([
    ['Companies/CO01/Shipments/sh1', {
      order_status: 'READY', status: 'READY', branch_uid: 'br-hq', parcel_issue_pending: 0,
      waybills: [{ tracking_number: 'MOCK1234567890', carrier_code: 'CJ', boxes: 1, issued_via: 'epost' }],
      ...custom.shipment,
    }],
    ['Companies/CO01/CarrierContracts/CJ', {
      active: true, approval: 'APPROVED', issuer: 'goodsflow', in_flight: 0, contract_code: 'MOCK-OK',
      ...custom.contract,
    }],
    ['Companies/CO01/System_Idempotency_Logs/parcel_issue_op1', {
      state: 'DONE', issue_ids: ['iss1'], response: { results: [], shipment: { waybills: [] } },
    }],
    ['Companies/CO01/System_Idempotency_Logs/usage_waybill_issue_iss1', {
      charge: { mode: 'COUNT_ONLY', units: 1, charged_units: 1, refunded: false, month: '202610' },
    }],
    ['Companies/CO01/UsageMonthly/202610', { waybill_issue: { count: 1, succeeded: 1 } }],
    ['system_config/global_apis', { goodsflow_api_key: 'key', parcel_mode: 'mock' }],
    ['system_config/usage_pricing', { waybill_issue: { unit_coins: 10 } }],
    ['Companies/CO01/WaybillIssues/iss1', {
      state: 'ISSUED', tracking_number: 'MOCK1234567890', issue_ref: 'REF_iss1', vendor_order_no: 'VORD-01',
      carrier_code: 'CJ', shipment_id: 'sh1', op_key: 'op1', charged_coins: 10, coin_ledger_id: 'coin_1',
      usage_month: '202610', ...custom.issue,
    }],
  ]);

  const makeRef = (p: string): any => ({
    path: p, id: p.split('/').pop() || '',
    get: async () => ({ id: p.split('/').pop() || '', exists: store.has(p), data: () => store.get(p) || {} }),
    collection: (sub: string) => ({ doc: (id: string) => makeRef(`${p}/${sub}/${id}`) }),
  });

  let txQueue = Promise.resolve();
  return {
    store,
    collection: (col: string) => ({ doc: (id: string) => makeRef(`${col}/${id}`) }),
    doc: (p: string) => makeRef(p),
    runTransaction: async (fn: any) => {
      const exec = async () => fn(new StrictTransaction({
        get: async (r: any) => {
          const p = r?.path || r;
          return { id: (p && typeof p === 'string') ? p.split('/').pop() : '', exists: store.has(p), docs: [], data: () => store.get(p) || {} };
        },
        set: (r: any, d: any, o?: any) => {
          assertNoUndef(d);
          store.set(r?.path || r, o?.merge ? { ...(store.get(r?.path || r) || {}), ...d } : d);
        },
        update: (r: any, d: any) => {
          assertNoUndef(d);
          store.set(r?.path || r, { ...(store.get(r?.path || r) || {}), ...d });
        },
      }));
      const res = txQueue.then(exec);
      txQueue = res.catch(() => {});
      return res;
    },
  };
}

describe('parcelCancel review2 test suite', () => {
  const cc = 'CO01';
  const actor = { uid: 'u1', company_code: cc, userData: { role: 'admin', branch: 'br-hq' } };

  beforeEach(() => { resetMockStorage(); });

  it('① 업체 cancel {ok:true} 직전에 resolve(ALIVE)가 ISSUED 커밋 -> 응답 200 ISSUED·송장 1·반환 0', async () => {
    const db = createStrictDb();
    let resolveExecuted = false;
    const fakeIssuer = {
      finalityMinutes: 120,
      cancel: async () => {
        await applyCancelOutcome(db, actor as any, { cc, issueId: 'iss1', outcome: 'ALIVE', nowMs: 2000, transitionActor: 'RESOLVE' });
        resolveExecuted = true;
        return { ok: true };
      },
    };
    const res = await cancelIssue(db, actor, { cc, issueId: 'iss1', idemHeader: 'idem-key-review2-0001', nowMs: 1000 }, { selectIssuerFn: () => fakeIssuer as any });
    expect(resolveExecuted).toBe(true);
    expect(res).toEqual({ status: 200, body: { state: 'ISSUED' } });
    expect(db.store.get('Companies/CO01/WaybillIssues/iss1').state).toBe('ISSUED');
    expect(db.store.get('Companies/CO01/Shipments/sh1').waybills).toHaveLength(1);
    expect(db.store.get('Companies/CO01/System_Idempotency_Logs/usage_waybill_issue_iss1').charge.refunded).toBe(false);
  });

  it('② 업체 거부 중 resolve(CANCELED) 커밋 -> 응답 200 CANCELED(409 아님)·반환 1회', async () => {
    const db = createStrictDb();
    const fakeIssuer = {
      finalityMinutes: 120,
      cancel: async () => {
        await applyCancelOutcome(db, actor as any, { cc, issueId: 'iss1', outcome: 'CANCELED', nowMs: 2000, transitionActor: 'RESOLVE' });
        return { ok: false, code: 'ALREADY_PICKED_UP' };
      },
    };
    const res = await cancelIssue(db, actor, { cc, issueId: 'iss1', idemHeader: 'idem-key-review2-0002', nowMs: 1000 }, { selectIssuerFn: () => fakeIssuer as any });
    expect(res).toEqual({ status: 200, body: { state: 'CANCELED' } });
    expect(db.store.get('Companies/CO01/WaybillIssues/iss1').state).toBe('CANCELED');
    expect(db.store.get('Companies/CO01/System_Idempotency_Logs/usage_waybill_issue_iss1').charge.refunded).toBe(true);
  });

  it('③ 트랜잭션2 직전 ISSUED 로 바뀜 -> 응답 ISSUED', async () => {
    const db = createStrictDb();
    const fakeIssuer = {
      finalityMinutes: 120,
      cancel: async () => {
        await applyCancelOutcome(db, actor as any, { cc, issueId: 'iss1', outcome: 'ALIVE', nowMs: 2000, transitionActor: 'RESOLVE' });
        return { ok: false, code: 'VENDOR_ERR' };
      },
    };
    const res = await cancelIssue(db, actor, { cc, issueId: 'iss1', idemHeader: 'idem-key-review2-0003', nowMs: 1000 }, { selectIssuerFn: () => fakeIssuer as any });
    expect(res).toEqual({ status: 200, body: { state: 'ISSUED' } });
    expect(db.store.get('Companies/CO01/WaybillIssues/iss1').state).toBe('ISSUED');
  });

  it('④ resolveCancelPending 경합 같은 2건 -> 한 번만 환불되고 둘 다 200 CANCELED', async () => {
    const db = createStrictDb({
      issue: { state: 'CANCEL_PENDING', cancel_requested_at: 2000 - 10 * 60000 },
      shipment: { parcel_issue_pending: 1 },
      contract: { in_flight: 1 },
    });
    const fakeIssuer = { finalityMinutes: 10, lookup: async () => ({ code: 'CANCELED' }) };
    const target = {
      cc, issueId: 'iss1', issue: db.store.get('Companies/CO01/WaybillIssues/iss1'),
      issuer: fakeIssuer as any, ctx: {} as any, nowMs: 2000,
    };
    const [res1, res2] = await Promise.all([
      resolveCancelPending(db, actor, target),
      resolveCancelPending(db, actor, target),
    ]);
    expect(res1).toEqual({ status: 200, body: { state: 'CANCELED' } });
    expect(res2).toEqual({ status: 200, body: { state: 'CANCELED' } });
    expect(db.store.get('Companies/CO01/WaybillIssues/iss1').state).toBe('CANCELED');
    expect(db.store.get('Companies/CO01/System_Idempotency_Logs/usage_waybill_issue_iss1').charge.refunded).toBe(true);
    expect(db.store.get('Companies/CO01/Shipments/sh1').parcel_issue_pending).toBe(0);
  });

  it('⑤ 업체 응답 undefined·null·{} -> 202·쓰기 0', async () => {
    for (const [idx, badResp] of [undefined, null, {}].entries()) {
      const db = createStrictDb();
      const fakeIssuer = { finalityMinutes: 120, cancel: async () => badResp };
      const res = await cancelIssue(db, actor, { cc, issueId: 'iss1', idemHeader: `idem-key-review2-0005-${idx}`, nowMs: 1000 }, {
        selectIssuerFn: () => fakeIssuer as any,
      });
      expect(res).toEqual({ status: 202, body: { state: 'CANCEL_PENDING' } });
      expect(db.store.get('Companies/CO01/WaybillIssues/iss1').state).toBe('CANCEL_PENDING');
    }
  });

  it('⑥ 취소 확인 중 새 키 발행 -> 409 ISSUE_UNRESOLVED', async () => {
    const db = createStrictDb({ shipment: { parcel_issue_pending: 1 } });
    await expect(reserveIssue(db, actor as any, {
      shipment_id: 'sh1', carrier_code: 'CJ', boxes: 1, recipient: {} as any,
    } as any, { opKey: 'new_op_1', requestHash: 'hash1', nowMs: 1000 })).rejects.toMatchObject({
      status: 409, code: 'ISSUE_UNRESOLVED',
    });
  });

  it('⑦ UNKNOWN 건 취소 -> 409 응답에 state: UNKNOWN', async () => {
    const db = createStrictDb({ issue: { state: 'UNKNOWN' } });
    await expect(cancelIssue(db, actor, { cc, issueId: 'iss1', idemHeader: 'idem-key-review2-0007', nowMs: 1000 }))
      .rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS', state: 'UNKNOWN' });
  });

  it('⑧ finalityMinutes 대체값 없음(소스 grep 단언)', () => {
    const filePath = path.resolve(__dirname, 'parcelResolveCancel.ts');
    const source = fs.readFileSync(filePath, 'utf8');
    expect(source).not.toMatch(/finalityMinutes\s*(\?\?|\|\|)/);
  });
});
