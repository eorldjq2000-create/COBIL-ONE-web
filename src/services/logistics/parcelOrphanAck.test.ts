import { describe, it, expect, vi } from 'vitest';
import { ackOrphan } from './parcelOrphanAck';
import { issueParcel } from './parcelIssue';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import { logWORMEvent } from '@/lib/audit/wormLogger';

vi.mock('@/lib/audit/wormLogger', () => ({
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w1', wormHash: 'h1' }),
}));

function assertNoUndef(obj: any) {
  if (obj === undefined) throw new Error('undefined in Firestore write');
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (v === undefined) throw new Error(`undefined key ${k}`);
      if (v && typeof v === 'object') assertNoUndef(v);
    }
  }
}

function createMockDb(custom: Record<string, any> = {}) {
  const store = new Map<string, any>();
  const cc = 'CO01';
  store.set(`Companies/${cc}/Shipments/sh1`, {
    order_status: 'READY', status: 'READY', branch_uid: 'br-hq', parcel_issue_pending: custom.parcel_issue_pending ?? 1, waybills: [], ...custom.shipment,
  });
  store.set(`Companies/${cc}/CarrierContracts/CJ`, {
    active: true, approval: 'APPROVED', issuer: 'goodsflow', in_flight: custom.in_flight ?? 5, contract_code: 'MOCK-OK', ...custom.contract,
  });
  store.set('SystemConfig/UsagePricing', { waybill_issue: { charging_enabled: false } });
  store.set('System_Config/MasterAPIs', { kill_switches: { parcel_issue: true } });
  store.set('system_config/global_apis', { goodsflow_api_key: 'key', parcel_mode: 'mock' });
  store.set(`Companies/${cc}`, { ai_token_balance: 10000, ...custom.company });
  if (custom.issues) {
    for (const [k, v] of Object.entries(custom.issues)) store.set(`Companies/${cc}/WaybillIssues/${k}`, v);
  }

  const makeRef = (p: string): any => ({
    path: p, id: p.split('/').pop() || '',
    get: async () => ({ id: p.split('/').pop() || '', exists: store.has(p), data: () => store.get(p) || {} }),
    collection: (sub: string) => ({
      doc: (id: string) => makeRef(`${p}/${sub}/${id}`),
      where: () => ({ isQuery: true, get: async () => ({ docs: [] }) }),
    }),
  });

  return {
    store,
    collection: (col: string) => ({ doc: (id: string) => makeRef(`${col}/${id}`) }),
    doc: (p: string) => makeRef(p),
    runTransaction: async (fn: any) => {
      const tx = new StrictTransaction({
        get: async (ref: any) => {
          if (ref && ('where' in ref || ref?.isQuery)) return { exists: true, docs: [] };
          const p = ref?.path || ref;
          if (typeof p !== 'string') return { exists: false, docs: [], data: () => ({}) };
          return { id: p.split('/').pop() || '', exists: store.has(p), docs: [], data: () => store.get(p) || {} };
        },
        set: (ref: any, data: any, opts?: any) => {
          assertNoUndef(data);
          const p = ref?.path || ref;
          store.set(p, opts?.merge ? { ...(store.get(p) || {}), ...data } : data);
        },
        update: (ref: any, data: any) => {
          assertNoUndef(data);
          const p = ref?.path || ref;
          store.set(p, { ...(store.get(p) || {}), ...data });
        },
      });
      return fn(tx);
    },
  };
}

describe('parcelOrphanAck service', () => {
  const cc = 'CO01';
  const actor = { uid: 'adm1', company_code: cc, userData: { role: 'admin' } };

  it('ORPHAN(원장 PROCESSING) -> ORPHAN_ACKED, 원장 COMPLETED, 카운터 -1, WORM 감사 1회', async () => {
    const issueId = 'iss-orp1';
    const db = createMockDb({
      in_flight: 5, parcel_issue_pending: 1,
      issues: { [issueId]: { state: 'ORPHAN', carrier_code: 'CJ', shipment_id: 'sh1', tracking_number: '6890000000', coin_ledger_id: 'c1' } },
    });
    db.store.set(`Companies/${cc}/CoinTransactions/c1`, { status: 'PROCESSING', coins: 100 });

    const res = await ackOrphan(db, actor, { cc, issueId, reason: '고아 송장 관리자 확인 종결', nowMs: 2000 });
    expect(res.status).toBe(200);
    expect(res.body.state).toBe('ORPHAN_ACKED');
    expect(db.store.get(`Companies/${cc}/CarrierContracts/CJ`).in_flight).toBe(4);
    expect(db.store.get(`Companies/${cc}/Shipments/sh1`).parcel_issue_pending).toBe(0);
    expect(db.store.get(`Companies/${cc}/CoinTransactions/c1`).status).toBe('COMPLETED');

    const iss = db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`);
    expect(iss.state).toBe('ORPHAN_ACKED');
    expect(iss.acked_reason).toBe('고아 송장 관리자 확인 종결');
    expect(iss.acked_by).toBe('adm1');
    expect(logWORMEvent).toHaveBeenCalledWith(expect.objectContaining({
      actionType: 'PARCEL_ISSUE_ORPHAN_ACK', targetId: issueId,
    }));
  });

  it('원장이 REFUNDED인 ORPHAN은 원장 상태를 수정하지 않는다', async () => {
    const issueId = 'iss-orp2';
    const db = createMockDb({
      issues: { [issueId]: { state: 'ORPHAN', carrier_code: 'CJ', shipment_id: 'sh1', coin_ledger_id: 'c2' } },
    });
    db.store.set(`Companies/${cc}/CoinTransactions/c2`, { status: 'REFUNDED' });
    const res = await ackOrphan(db, actor, { cc, issueId, reason: '이미 환불된 고아 종결', nowMs: 2000 });
    expect(res.status).toBe(200);
    expect(db.store.get(`Companies/${cc}/CoinTransactions/c2`).status).toBe('REFUNDED');
  });

  it('두 번째 호출 시 200 현재 상태 및 쓰기 0', async () => {
    const issueId = 'iss-orp3';
    const db = createMockDb({
      issues: { [issueId]: { state: 'ORPHAN_ACKED', carrier_code: 'CJ', shipment_id: 'sh1' } },
    });
    const beforeSize = db.store.size;
    const res = await ackOrphan(db, actor, { cc, issueId, reason: '재확인 종결', nowMs: 3000 });
    expect(res.status).toBe(200);
    expect(res.body.state).toBe('ORPHAN_ACKED');
    expect(db.store.size).toBe(beforeSize);
  });

  it('PENDING 상태에서 ack-orphan 시 409 INVALID_STATUS', async () => {
    const issueId = 'iss-pend';
    const db = createMockDb({
      issues: { [issueId]: { state: 'PENDING', carrier_code: 'CJ', shipment_id: 'sh1' } },
    });
    const res = await ackOrphan(db, actor, { cc, issueId, reason: '펜딩 종결 시도', nowMs: 2000 });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('INVALID_STATUS');
  });

  it('계약 in_flight 50(전부 ORPHAN)에서 새 발행 409 CONTRACT_BUSY -> 1건 ack -> 같은 발행 성공', async () => {
    const db = createMockDb({
      in_flight: 50,
      parcel_issue_pending: 0,
      issues: { 'iss-orp-50': { state: 'ORPHAN', carrier_code: 'CJ', shipment_id: 'sh-other' } },
    });
    db.store.set(`Companies/${cc}/Shipments/sh-other`, { parcel_issue_pending: 1 });
    const mockOkIssuer = {
      id: 'mock', finalityMinutes: 120,
      checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => ({ ok: true as const, trackingNumber: '68912345678', issueRef: 'REF-NEW' }),
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }),
      cancel: async () => ({ ok: true as const }),
    };
    const input = {
      shipment_id: 'sh1', carrier_code: 'CJ' as const,
      recipient: { name: '홍길동', phone: '01012345678', zip: '06234', address: '서울' },
      parcel: { item_name: '상품', size: 'M' as const }, boxes: 1,
    };

    await expect(issueParcel(db, actor, input, 'busy-key-12345678', {
      nowMs: 1000, selectIssuerFn: () => mockOkIssuer as any,
    })).rejects.toMatchObject({ status: 409, code: 'CONTRACT_BUSY' });

    const rAck = await ackOrphan(db, actor, { cc, issueId: 'iss-orp-50', reason: '용량 확보 확인 종결', nowMs: 2000 });
    expect(rAck.status).toBe(200);
    expect(db.store.get(`Companies/${cc}/CarrierContracts/CJ`).in_flight).toBe(49);

    const r2 = await issueParcel(db, actor, input, 'busy-key-87654321', {
      nowMs: 3000, selectIssuerFn: () => mockOkIssuer as any,
    });
    expect(r2.status).toBe(200);
    expect(r2.body.results[0].state).toBe('ISSUED');
  });

  it('viewer 권한 403 및 다른 회사 issueId 404', async () => {
    const db = createMockDb({
      issues: { 'iss-1': { state: 'ORPHAN', carrier_code: 'CJ', shipment_id: 'sh1' } },
    });
    const rViewer = await ackOrphan(db, { uid: 'v1', company_code: cc, userData: { role: 'viewer' } }, {
      cc, issueId: 'iss-1', reason: '뷰어 종결 시도', nowMs: 2000,
    });
    expect(rViewer.status).toBe(403);
    expect(rViewer.body.code).toBe('PARCEL_FORBIDDEN');

    const rNotFound = await ackOrphan(db, actor, {
      cc, issueId: 'iss-other-company', reason: '타사 ID 종결 시도', nowMs: 2000,
    });
    expect(rNotFound.status).toBe(404);
    expect(rNotFound.body.code).toBe('ISSUE_NOT_FOUND');
  });
});
