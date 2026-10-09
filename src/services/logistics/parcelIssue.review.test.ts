import { describe, it, expect, vi } from 'vitest';
import { issueParcel } from './parcelIssue';
import { finalizeBox } from './parcelIssueFinalize';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import * as parcelRateLimit from '@/lib/logistics/parcelRateLimit';
import type { IssueInput } from '@/lib/logistics/parcel/issueInput';

describe('parcelIssue review tests (K1, K3, K6, K7, K8, K9, K10, A, B, BUDGET)', () => {
  const cc = 'COMP01';
  const actor = { uid: 'user-1', company_code: cc, userData: { role: 'admin', branch: 'br-hq' } };
  const input: IssueInput = {
    shipment_id: 'ship-1', carrier_code: 'CJ', boxes: 1,
    recipient: { name: '홍길동', phone: '01012345678', zip: '06234', address: '서울 강남구' },
    parcel: { item_name: '상품', size: 'M' },
  };

  const createMockDb = (customData: Record<string, any> = {}) => {
    const store = new Map<string, any>();
    store.set(`Companies/${cc}/Shipments/ship-1`, { order_status: 'READY', status: 'READY', branch_uid: 'br-hq', parcel_issue_pending: 0, waybills: [], ...customData.shipment });
    store.set(`Companies/${cc}/CarrierContracts/CJ`, { active: true, approval: 'APPROVED', in_flight: 0, issuer: 'goodsflow', contract_code: 'CC1', sender: { name: '발송인' }, ...customData.contract });
    store.set('SystemConfig/UsagePricing', { waybill_issue: { charging_enabled: false }, ...customData.pricing });
    store.set('System_Config/MasterAPIs', { kill_switches: { parcel_issue: true }, ...customData.masterApis });
    store.set('system_config/global_apis', { goodsflow_api_key: 'test-key', parcel_mode: 'test', ...customData.globalApis });
    store.set(`Companies/${cc}`, { ai_token_balance: 10000, ...customData.company });

    const ref = (p: string, id: string): any => ({
      path: p, id, get: async () => ({ exists: store.has(p), data: () => store.get(p) || {} }),
      collection: (sub: string) => ({
        doc: (subId: string) => ref(`${p}/${sub}/${subId}`, subId),
        where: () => ({ isQuery: true, get: async () => ({ docs: customData.dupDocs || [] }) }),
      }),
    });
    return {
      store, collection: (col: string) => ({ doc: (id: string) => ref(`${col}/${id}`, id) }),
      doc: (p: string) => ref(p, p.split('/').pop() || ''),
      runTransaction: async (fn: any) => fn(new StrictTransaction({
        get: async (r: any) => {
          if (r && ('where' in r || r?.isQuery)) return { exists: true, docs: customData.dupDocs || [] };
          const p = r.path || r; const d = store.get(p);
          return { id: r.id || (typeof p === 'string' ? p.split('/').pop() : ''), exists: d !== undefined, docs: [], data: () => d || {} };
        },
        set: (r: any, d: any, o?: any) => store.set(r.path || r, o?.merge ? { ...(store.get(r.path || r) || {}), ...d } : d),
        update: (r: any, d: any) => store.set(r.path || r, { ...(store.get(r.path || r) || {}), ...d }),
      })),
    };
  };

  it('K1: call_started_at이 기록된 상태에서 재진입 시 다시 부르지 않고 CALL_INTERRUPTED로 종결한다', async () => {
    const db = createMockDb(); let issueCalls = 0;
    const mockIssuer = {
      id: 'mock', finalityMinutes: 120, checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => { issueCalls++; return { ok: true as const, trackingNumber: '68912345678' }; },
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }), cancel: async () => ({ ok: true as const }),
    };
    const key = 'callstart-key-1234';
    const res = await issueParcel(db, actor, input, key, { nowMs: 1000, selectIssuerFn: () => mockIssuer as any });
    expect(res.status).toBe(200); expect(issueCalls).toBe(1);

    const issueId = res.body.results[0].issue_id;
    db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`).state = 'PENDING';
    db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`).call_started_at = 1050;
    db.store.get(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_` + issueId.split('_')[0]).state = 'PARTIAL';

    const replayRes = await issueParcel(db, actor, input, key, { nowMs: 126000, selectIssuerFn: () => mockIssuer as any });
    expect(issueCalls).toBe(1);
    expect(replayRes.body.results[0].state).toBe('UNKNOWN');
    expect(replayRes.body.results[0].error_code).toBe('CALL_INTERRUPTED');
  });

  it('K3: 2분 전 미완료 요청(202)은 2분 경과 후 같은 키 재요청 시 이어받아 종결한다', async () => {
    const db = createMockDb();
    const mockIssuer = {
      id: 'mock', finalityMinutes: 120, checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => ({ ok: true as const, trackingNumber: '68912345678' }),
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }), cancel: async () => ({ ok: true as const }),
    };
    const key = 'k3-resume-key-1234';
    const firstRes = await issueParcel(db, actor, input, key, { nowMs: 1000, selectIssuerFn: () => mockIssuer as any });
    const issueId = firstRes.body.results[0].issue_id;
    const opK = issueId.split('_')[0];
    const opDoc = db.store.get(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_${opK}`);
    const issueDoc = db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`);
    issueDoc.state = 'PENDING'; delete issueDoc.call_started_at; opDoc.state = 'PENDING';
    db.store.get(`Companies/${cc}/Shipments/ship-1`).parcel_issue_pending = 1;
    db.store.get(`Companies/${cc}/Shipments/ship-1`).waybills = [];
    db.store.get(`Companies/${cc}/CarrierContracts/CJ`).in_flight = 1;

    const res202 = await issueParcel(db, actor, input, key, { nowMs: 31000, selectIssuerFn: () => mockIssuer as any });
    expect(res202.status).toBe(202);

    const resResume = await issueParcel(db, actor, input, key, { nowMs: 126000, selectIssuerFn: () => mockIssuer as any });
    expect(resResume.status).toBe(200);
    expect(resResume.body.results[0].state).toBe('ISSUED');
  });

  it('K6: issuer.issue 예외 발생 시 UNKNOWN(CALL_FAILED)으로 확정되어 PENDING이 남지 않는다', async () => {
    const db = createMockDb();
    const throwIssuer = {
      id: 'mock', finalityMinutes: 120, checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => { throw new Error('Network crash'); },
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }), cancel: async () => ({ ok: true as const }),
    };
    const res = await issueParcel(db, actor, input, 'k6-throw-key-12345', { nowMs: 1000, selectIssuerFn: () => throwIssuer as any });
    expect(res.body.results[0].state).toBe('UNKNOWN');
    expect(res.body.results[0].error_code).toBe('CALL_FAILED');
  });

  it('K7: 확정 트랜잭션에서 송장 수 20개 초과 시 ORPHAN으로 종결한다', async () => {
    const waybills20 = Array.from({ length: 20 }, (_, i) => ({ carrier_code: 'CJ', tracking_number: `NUM${10000000 + i}`, boxes: 1 }));
    const db = createMockDb({ shipment: { waybills: waybills20, parcel_issue_pending: 1 } });
    db.store.set(`Companies/${cc}/WaybillIssues/k7-issue`, { state: 'PENDING', carrier_code: 'CJ', shipment_id: 'ship-1', op_key: 'k7-op' });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_k7-op`, { operation: 'parcel_issue', schema: 'parcel_v1', state: 'PENDING', issue_ids: ['k7-issue'] });
    const res = await finalizeBox(db, actor, { cc, issueId: 'k7-issue', result: { ok: true, trackingNumber: '68999999999', issueRef: 'k7-ref' }, nowMs: 1000 });
    expect(res.state).toBe('ORPHAN');
  });

  it('K8: 같은 출하에 동일 송장번호가 다른 issueId로 있으면 UNKNOWN(DUPLICATE_TRACKING_IN_SHIPMENT)', async () => {
    const db = createMockDb({ shipment: { waybills: [{ carrier_code: 'CJ', tracking_number: '68912345678', issue_id: 'other-issue' }], parcel_issue_pending: 1 } });
    db.store.set(`Companies/${cc}/WaybillIssues/k8-issue`, { state: 'PENDING', carrier_code: 'CJ', shipment_id: 'ship-1', op_key: 'k8-op' });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_k8-op`, { operation: 'parcel_issue', schema: 'parcel_v1', state: 'PENDING', issue_ids: ['k8-issue'] });
    const res = await finalizeBox(db, actor, { cc, issueId: 'k8-issue', result: { ok: true, trackingNumber: '68912345678', issueRef: 'k8-ref' }, nowMs: 1000 });
    expect(res.state).toBe('UNKNOWN');
    expect(res.error_code).toBe('DUPLICATE_TRACKING_IN_SHIPMENT');
  });

  it('K9: 환불 결과가 refunded:true가 아니면 REFUND_INVARIANT_BROKEN 예외를 던진다', async () => {
    const db = createMockDb({ shipment: { parcel_issue_pending: 1 }, contract: { in_flight: 1 } });
    db.store.set(`Companies/${cc}/WaybillIssues/k9-issue`, { state: 'PENDING', carrier_code: 'CJ', shipment_id: 'ship-1', op_key: 'k9-op', charged_coins: 100, coin_ledger_id: 'ledger-k9' });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_k9-op`, { operation: 'parcel_issue', schema: 'parcel_v1', state: 'PENDING', issue_ids: ['k9-issue'] });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/usage_waybill_issue_k9-issue`, { charge: { refunded: true } });
    await expect(finalizeBox(db, actor, { cc, issueId: 'k9-issue', result: { ok: false, retryable: false, code: 'FAIL', message: '실패' }, nowMs: 1000 })).rejects.toThrow('REFUND_INVARIANT_BROKEN');
  });

  it('K10: 원장 상태가 PROCESSING이 아니면 송장을 붙이지 않고 UNKNOWN(LEDGER_STATE_MISMATCH)으로 종결한다', async () => {
    const db = createMockDb();
    db.store.set(`Companies/${cc}/WaybillIssues/k10-issue`, { state: 'PENDING', carrier_code: 'CJ', shipment_id: 'ship-1', op_key: 'k10-op', coin_ledger_id: 'ledger-k10' });
    db.store.set(`Companies/${cc}/CoinTransactions/ledger-k10`, { status: 'REFUNDED' });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_k10-op`, { operation: 'parcel_issue', schema: 'parcel_v1', state: 'PENDING', issue_ids: ['k10-issue'] });
    const res = await finalizeBox(db, actor, { cc, issueId: 'k10-issue', result: { ok: true, trackingNumber: '68912345678', issueRef: 'k10-ref' }, nowMs: 1000 });
    expect(res.state).toBe('UNKNOWN');
    expect(res.error_code).toBe('LEDGER_STATE_MISMATCH');
  });

  it('A: 실제 selectIssuer 경로로 keys가 전달되어 null이 아니고 mock fetch 1회 호출된다', async () => {
    const db = createMockDb(); const origFetch = global.fetch; let fetchCalls = 0;
    global.fetch = vi.fn().mockImplementation(async () => {
      fetchCalls++;
      return new Response(JSON.stringify({ data: { invoiceNo: '68912345678', transNo: 'TRANS1' } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    try {
      const res = await issueParcel(db, actor, input, 'actual-issuer-key', { nowMs: 1000 });
      expect(res.status).toBe(200); expect(fetchCalls).toBe(1);
      expect(res.body.results[0].state).toBe('ISSUED');
    } finally {
      global.fetch = origFetch;
    }
  });

  it('B: checkParcelLimit 초과 시 RATE_LIMITED로 확정되고 업체 호출 0회이다', async () => {
    const db = createMockDb(); let issueCalls = 0;
    const mockIssuer = {
      id: 'mock', finalityMinutes: 120, checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => { issueCalls++; return { ok: true as const, trackingNumber: '68912345678' }; },
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }), cancel: async () => ({ ok: true as const }),
    };
    vi.spyOn(parcelRateLimit, 'checkParcelLimit').mockResolvedValueOnce({ ok: false, code: 'RATE_LIMITED', retryAfterSec: 60 });
    const res = await issueParcel(db, actor, input, 'limit-exceeded-key', { nowMs: 1000, selectIssuerFn: () => mockIssuer as any });
    expect(res.body.results[0].state).toBe('FAILED');
    expect(res.body.results[0].error_code).toBe('RATE_LIMITED');
    expect(issueCalls).toBe(0);
  });

  it('F: 45초 예산 초과 시 BUDGET으로 확정되고 남은 박스를 종결한다', async () => {
    const db = createMockDb(); let issueCalls = 0;
    const mockIssuer = {
      id: 'mock', finalityMinutes: 120, checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => { issueCalls++; return { ok: true as const, trackingNumber: '68912345678' }; },
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }), cancel: async () => ({ ok: true as const }),
    };
    let t = 0;
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => { t += 50000; return t; });
    try {
      const res = await issueParcel(db, actor, input, 'budget-key-12345', { nowMs: 1000, selectIssuerFn: () => mockIssuer as any });
      expect(res.body.results[0].state).toBe('FAILED');
      expect(res.body.results[0].error_code).toBe('BUDGET');
      expect(issueCalls).toBe(0);
    } finally {
      nowSpy.mockRestore();
    }
  });
});
