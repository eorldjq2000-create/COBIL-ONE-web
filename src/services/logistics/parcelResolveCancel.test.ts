import { describe, it, expect, beforeEach } from 'vitest';
import { resolveCancelPending } from './parcelResolveCancel';
import { resolveIssue } from './parcelResolve';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import { mockIssuer, resetMockStorage } from '@/lib/logistics/issue/mockIssuer';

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
      branch_uid: 'br-hq',
      parcel_issue_pending: 1,
      waybills: [{ tracking_number: 'MOCK1234567890', carrier_code: 'CJ', boxes: 1, issued_via: 'epost' }],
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
      state: 'DONE',
      issue_ids: ['iss1'],
      response: { results: [], shipment: { waybills: [] } },
    }],
    ['Companies/CO01/System_Idempotency_Logs/parcel_cancel_cop1', {
      state: 'PENDING',
      issue_ids: ['iss1'],
      response: {},
    }],
    ['system_config/global_apis', { goodsflow_api_key: 'key', parcel_mode: 'mock' }],
    ['Companies/CO01/WaybillIssues/iss1', {
      state: 'CANCEL_PENDING',
      tracking_number: 'MOCK1234567890',
      issue_ref: 'REF_iss1',
      vendor_order_no: 'VORD-01',
      carrier_code: 'CJ',
      shipment_id: 'sh1',
      op_key: 'op1',
      cancel_op_key: 'cop1',
      cancel_requested_at: 1000,
      usage_month: '202610',
      ...custom.issue,
    }],
  ]);

  const makeRef = (p: string): any => ({
    path: p,
    id: p.split('/').pop() || '',
    get: async () => ({ id: p.split('/').pop() || '', exists: store.has(p), data: () => store.get(p) || {} }),
    collection: (sub: string) => ({
      doc: (id: string) => makeRef(`${p}/${sub}/${id}`),
    }),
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

describe('parcelResolveCancel & resolveIssue CANCEL_PENDING', () => {
  const cc = 'CO01';
  const actor = { uid: 'u1', company_code: cc, userData: { role: 'admin', branch: 'br-hq' } };

  beforeEach(() => {
    resetMockStorage();
  });

  it('NOT_FOUND 1회(대기 전) -> 유지(CANCEL_PENDING) 및 송장 유지, 쓰기 0', async () => {
    const db = createMockDb();
    const sizeBefore = db.store.size;
    const res = await resolveIssue(db, actor, {
      cc,
      issueId: 'iss1',
      nowMs: 1000 + 10 * 60000,
    });

    expect(res).toEqual({ status: 200, body: { state: 'CANCEL_PENDING' } });
    expect(db.store.get('Companies/CO01/WaybillIssues/iss1').state).toBe('CANCEL_PENDING');
    expect(db.store.size).toBe(sizeBefore);
  });

  it('대기 시간(finalityMinutes) 경과 뒤 NOT_FOUND -> CANCELED, 송장 제거', async () => {
    const db = createMockDb();
    const res = await resolveIssue(db, actor, {
      cc,
      issueId: 'iss1',
      nowMs: 1000 + 121 * 60000,
    });

    expect(res).toEqual({ status: 200, body: { state: 'CANCELED' } });
    expect(db.store.get('Companies/CO01/WaybillIssues/iss1').state).toBe('CANCELED');
    expect(db.store.get('Companies/CO01/Shipments/sh1').waybills).toEqual([]);
    expect(db.store.get('Companies/CO01/Shipments/sh1').parcel_issue_pending).toBe(0);
    expect(db.store.get('Companies/CO01/CarrierContracts/CJ').in_flight).toBe(0);
  });

  it('업체 lookup 응답 CANCELED -> 대기 시간 무관 즉시 CANCELED', async () => {
    await mockIssuer.issue({
      issueId: 'iss1',
      vendorOrderNo: 'VORD-01',
      ctx: { contract: { contract_code: 'MOCK-OK' } } as any,
      recipient: {} as any,
      parcel: {} as any,
    }, 1000);

    await mockIssuer.cancel('REF_iss1', { contract: { contract_code: 'MOCK-OK' } } as any, 1500);

    const db = createMockDb({ issue: { cancel_requested_at: 2000 - 10 * 60000 } });
    const res = await resolveIssue(db, actor, {
      cc,
      issueId: 'iss1',
      nowMs: 2000,
    });

    expect(res).toEqual({ status: 200, body: { state: 'CANCELED' } });
    expect(db.store.get('Companies/CO01/WaybillIssues/iss1').state).toBe('CANCELED');
  });

  it('업체 lookup 응답 살아 있음(ok:true) -> ISSUED 복귀 및 카운터 -1', async () => {
    await mockIssuer.issue({
      issueId: 'iss1',
      vendorOrderNo: 'VORD-01',
      ctx: { contract: { contract_code: 'MOCK-OK' } } as any,
      recipient: {} as any,
      parcel: {} as any,
    }, 1000);

    const db = createMockDb({ issue: { cancel_requested_at: 2000 - 10 * 60000 } });
    const res = await resolveIssue(db, actor, {
      cc,
      issueId: 'iss1',
      nowMs: 2000,
    });

    expect(res).toMatchObject({
      status: 200,
      body: { state: 'ISSUED', tracking_number: expect.any(String) },
    });
    expect(db.store.get('Companies/CO01/WaybillIssues/iss1').state).toBe('ISSUED');
    expect(db.store.get('Companies/CO01/Shipments/sh1').parcel_issue_pending).toBe(0);
    expect(db.store.get('Companies/CO01/CarrierContracts/CJ').in_flight).toBe(0);
  });
});
