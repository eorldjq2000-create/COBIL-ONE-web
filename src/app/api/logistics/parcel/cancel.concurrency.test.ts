import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { applyCancelOutcome } from '@/services/logistics/parcelCancelApply';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import { DELETE } from '@/app/api/logistics/shipments/[id]/waybill/route';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

function createMockDb(custom: Record<string, any> = {}) {
  const store = new Map<string, any>([
    ['Companies/CO01/Shipments/sh1', {
      order_status: 'READY',
      status: 'READY',
      branch_uid: 'br-hq',
      parcel_issue_pending: 1,
      waybills: [{ tracking_number: 'TRACK999', carrier_code: 'CJ', boxes: 1, issued_via: 'epost' }],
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
    ['Companies/CO01/UsageMonthly/202610', {
      waybill_issue: { count: 1, succeeded: 1 },
    }],
    ['Companies/CO01/WaybillIssues/iss1', {
      state: 'CANCEL_PENDING',
      tracking_number: 'TRACK999',
      carrier_code: 'CJ',
      shipment_id: 'sh1',
      op_key: 'op1',
      cancel_op_key: 'cop1',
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
        store.set(r?.path || r, o?.merge ? { ...(store.get(r?.path || r) || {}), ...d } : d);
      },
      update: (r: any, d: any) => {
        store.set(r?.path || r, { ...(store.get(r?.path || r) || {}), ...d });
      },
    })),
  };
}

describe('cancel concurrency tests', () => {
  const actor = { uid: 'u1', company_code: 'CO01', branch: 'br-hq', role: 'admin', rank: '사원' };

  it('(e) cancel Tx2 와 resolve 가 겹칠 때 한 갈래만 반영되고 두 번째는 쓰기 0', async () => {
    const db = createMockDb();

    const r1 = await applyCancelOutcome(db, actor, {
      cc: 'CO01',
      issueId: 'iss1',
      outcome: 'CANCELED',
      nowMs: 5000,
      transitionActor: 'CANCEL',
    });
    expect(r1.transitioned).toBe(true);
    expect(r1.state).toBe('CANCELED');

    const sizeAfterR1 = db.store.size;

    // 두 번째 호출 (resolve 측)
    const r2 = await applyCancelOutcome(db, actor, {
      cc: 'CO01',
      issueId: 'iss1',
      outcome: 'CANCELED',
      nowMs: 5001,
      transitionActor: 'RESOLVE',
    });
    expect(r2.transitioned).toBe(false);
    expect(r2.state).toBe('CANCELED');
    expect(db.store.size).toBe(sizeAfterR1);
  });

  it('(f) 업체 발행 송장에 기존 DELETE 시 409 USE_ISSUE_CANCEL, 송장 보존', async () => {
    const db = createMockDb();
    vi.mocked(mocks.verifyUser).mockResolvedValue({
      status: 200,
      uid: 'u1',
      userData: { company_code: 'CO01', branch: 'br-hq', role: 'admin', rank: '사원' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    // Mock global db in firebaseAdmin for DELETE route
    const req = new NextRequest('http://localhost/api/logistics/shipments/sh1/waybill?tracking_number=TRACK999', {
      method: 'DELETE',
    });

    // Directly test the route with mock db
    const origRunTx = (await import('@/lib/firebaseAdmin')).db.runTransaction;
    const origCol = (await import('@/lib/firebaseAdmin')).db.collection;
    (await import('@/lib/firebaseAdmin')).db.runTransaction = db.runTransaction;
    (await import('@/lib/firebaseAdmin')).db.collection = db.collection;

    try {
      const res = await DELETE(req, { params: Promise.resolve({ id: 'sh1' }) });
      expect(res.status).toBe(409);
      const json = await res.json();
      expect(json.code).toBe('USE_ISSUE_CANCEL');

      const ship = db.store.get('Companies/CO01/Shipments/sh1');
      expect(ship.waybills.length).toBe(1);
      expect(ship.waybills[0].tracking_number).toBe('TRACK999');
    } finally {
      (await import('@/lib/firebaseAdmin')).db.runTransaction = origRunTx;
      (await import('@/lib/firebaseAdmin')).db.collection = origCol;
    }
  });
});
