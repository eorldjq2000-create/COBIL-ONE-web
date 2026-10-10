import { describe, it, expect, beforeEach } from 'vitest';
import { cancelIssue } from './parcelCancel';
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
      order_status: 'READY', status: 'READY', branch_uid: 'br-hq', parcel_issue_pending: 0,
      waybills: [{ tracking_number: 'MOCK1234567890', carrier_code: 'CJ', boxes: 1, issued_via: 'epost' }], ...custom.shipment,
    }],
    ['Companies/CO01/CarrierContracts/CJ', {
      active: true, approval: 'APPROVED', issuer: 'goodsflow', in_flight: 0, contract_code: 'MOCK-OK', ...custom.contract,
    }],
    ['Companies/CO01/System_Idempotency_Logs/parcel_issue_op1', {
      state: 'DONE', issue_ids: ['iss1'], response: { results: [], shipment: { waybills: [] } },
    }],
    ['system_config/global_apis', { goodsflow_api_key: 'key', parcel_mode: 'mock' }],
    ['Companies/CO01/WaybillIssues/iss1', {
      state: 'ISSUED', tracking_number: 'MOCK1234567890', issue_ref: 'REF_iss1', vendor_order_no: 'VORD-01',
      carrier_code: 'CJ', shipment_id: 'sh1', op_key: 'op1', usage_month: '202610', ...custom.issue,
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

describe('parcelCancel service', () => {
  const cc = 'CO01';
  const actor = { uid: 'u1', company_code: cc, userData: { role: 'admin', branch: 'br-hq' } };

  beforeEach(() => { resetMockStorage(); });

  it('정상 취소: ISSUED -> 취소 성공 -> CANCELED, 송장 제거, 카운터 0 복귀', async () => {
    await mockIssuer.issue({
      issueId: 'iss1', vendorOrderNo: 'VORD-01', ctx: { contract: { contract_code: 'MOCK-OK' } } as any,
      recipient: {} as any, parcel: {} as any,
    }, 1000);

    const db = createMockDb();
    const res = await cancelIssue(db, actor, { cc, issueId: 'iss1', idemHeader: 'idem-key-123456789012', nowMs: 2000 });
    expect(res).toEqual({ status: 200, body: { state: 'CANCELED' } });
    expect(db.store.get('Companies/CO01/WaybillIssues/iss1').state).toBe('CANCELED');
    expect(db.store.get('Companies/CO01/Shipments/sh1').waybills).toEqual([]);
    expect(db.store.get('Companies/CO01/Shipments/sh1').parcel_issue_pending).toBe(0);
    expect(db.store.get('Companies/CO01/CarrierContracts/CJ').in_flight).toBe(0);
  });

  it('거부: 11분 뒤 ALREADY_PICKED_UP -> ISSUED 복귀, 409 CANCEL_REJECTED', async () => {
    await mockIssuer.issue({
      issueId: 'iss1', vendorOrderNo: 'VORD-01', ctx: { contract: { contract_code: 'MOCK-OK' } } as any,
      recipient: {} as any, parcel: {} as any,
    }, 1000);

    const db = createMockDb();
    const res = await cancelIssue(db, actor, { cc, issueId: 'iss1', idemHeader: 'idem-key-123456789012', nowMs: 1000 + 11 * 60000 });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'CANCEL_REJECTED', reason_code: 'ALREADY_PICKED_UP' });
    expect(db.store.get('Companies/CO01/WaybillIssues/iss1').state).toBe('ISSUED');
    expect(db.store.get('Companies/CO01/Shipments/sh1').parcel_issue_pending).toBe(0);
  });

  it('불명: cancel 예외 시 202 CANCEL_PENDING 반환 및 카운터 +1 유지', async () => {
    const db = createMockDb();
    const customSelectIssuer = () => ({
      ...mockIssuer,
      cancel: async () => { throw new Error('NETWORK_TIMEOUT'); },
    });

    const res = await cancelIssue(db, actor, { cc, issueId: 'iss1', idemHeader: 'idem-key-123456789012', nowMs: 2000 }, { selectIssuerFn: customSelectIssuer as any });
    expect(res).toEqual({ status: 202, body: { state: 'CANCEL_PENDING' } });
    expect(db.store.get('Companies/CO01/WaybillIssues/iss1').state).toBe('CANCEL_PENDING');
    expect(db.store.get('Companies/CO01/Shipments/sh1').parcel_issue_pending).toBe(1);
    expect(db.store.get('Companies/CO01/CarrierContracts/CJ').in_flight).toBe(1);
  });

  it('동일 키 재요청: DONE 뒤 저장 응답 반환 및 쓰기 0', async () => {
    await mockIssuer.issue({
      issueId: 'iss1', vendorOrderNo: 'VORD-01', ctx: { contract: { contract_code: 'MOCK-OK' } } as any,
      recipient: {} as any, parcel: {} as any,
    }, 1000);

    const db = createMockDb();
    await cancelIssue(db, actor, { cc, issueId: 'iss1', idemHeader: 'idem-key-123456789012', nowMs: 2000 });
    const sizeBefore = db.store.size;

    const replayRes = await cancelIssue(db, actor, { cc, issueId: 'iss1', idemHeader: 'idem-key-123456789012', nowMs: 3000 });
    expect(replayRes).toEqual({ status: 200, body: { state: 'CANCELED' } });
    expect(db.store.size).toBe(sizeBefore);
  });

  it('동일 키 다른 issueId -> 409 IDEMPOTENCY_KEY_REUSED', async () => {
    const db = createMockDb();
    await cancelIssue(db, actor, { cc, issueId: 'iss1', idemHeader: 'idem-key-123456789012', nowMs: 2000 });
    await expect(cancelIssue(db, actor, { cc, issueId: 'iss2', idemHeader: 'idem-key-123456789012', nowMs: 3000 }))
      .rejects.toMatchObject({ status: 409, code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('상태별 검증: CANCELED는 200 쓰기0, PENDING/UNKNOWN/DELIVERED는 409', async () => {
    const dbCanceled = createMockDb({ issue: { state: 'CANCELED' } });
    const sizeB = dbCanceled.store.size;
    const resC = await cancelIssue(dbCanceled, actor, { cc, issueId: 'iss1', idemHeader: 'idem-key-123456789012', nowMs: 2000 });
    expect(resC).toEqual({ status: 200, body: { state: 'CANCELED' } });
    expect(dbCanceled.store.size).toBe(sizeB);

    const dbPending = createMockDb({ issue: { state: 'PENDING' } });
    await expect(cancelIssue(dbPending, actor, { cc, issueId: 'iss1', idemHeader: 'idem-key-123456789012', nowMs: 2000 }))
      .rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS' });

    const dbDelivered = createMockDb({ shipment: { status: 'DELIVERED', order_status: 'DELIVERED' } });
    await expect(cancelIssue(dbDelivered, actor, { cc, issueId: 'iss1', idemHeader: 'idem-key-123456789012', nowMs: 2000 }))
      .rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS' });
  });

  it('격리 및 권한: 다른 지점 403, viewer 403, 다른 회사 404, 키 누락 400', async () => {
    const db = createMockDb();
    const branchActor = { uid: 'u2', company_code: cc, userData: { role: 'user', branch: 'br-other', rank: '사원' } };
    await expect(cancelIssue(db, branchActor, { cc, issueId: 'iss1', idemHeader: 'idem-key-123456789012', nowMs: 2000 }))
      .rejects.toMatchObject({ status: 403 });

    const viewerActor = { uid: 'u3', company_code: cc, userData: { role: 'viewer', branch: 'br-hq' } };
    await expect(cancelIssue(db, viewerActor, { cc, issueId: 'iss1', idemHeader: 'idem-key-123456789012', nowMs: 2000 }))
      .rejects.toMatchObject({ status: 403, code: 'PARCEL_FORBIDDEN' });

    const sizeBefore = db.store.size;
    await expect(cancelIssue(db, actor, { cc: 'OTHER_CO', issueId: 'iss1', idemHeader: 'idem-key-123456789012', nowMs: 2000 }))
      .rejects.toMatchObject({ status: 404, code: 'ISSUE_NOT_FOUND' });
    expect(db.store.size).toBe(sizeBefore);

    await expect(cancelIssue(db, actor, { cc, issueId: 'iss1', idemHeader: '', nowMs: 2000 }))
      .rejects.toMatchObject({ status: 400, code: 'INVALID_IDEMPOTENCY_KEY' });
  });
});
