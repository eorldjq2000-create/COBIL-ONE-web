import { describe, it, expect } from 'vitest';
import { issueParcel } from './parcelIssue';
import { finalizeBox } from './parcelIssueFinalize';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import type { IssueInput } from '@/lib/logistics/parcel/issueInput';

describe('parcelIssue review tests (K1, K3, K6, K7, K8, K9, K10)', () => {
  const cc = 'COMP01';
  const actor = { uid: 'user-1', company_code: cc, userData: { role: 'admin', branch: 'br-hq' } };
  const input: IssueInput = {
    shipment_id: 'ship-1', carrier_code: 'CJ',
    recipient: { name: '홍길동', phone: '01012345678', zip: '06234', address: '서울 강남구' },
    parcel: { item_name: '상품', size: 'M' }, boxes: 1,
  };

  const createMockDb = (customData: Record<string, any> = {}) => {
    const store = new Map<string, any>();
    store.set(`Companies/${cc}/Shipments/ship-1`, {
      order_status: 'READY', status: 'READY', branch_uid: 'br-hq', parcel_issue_pending: 0, waybills: [], ...customData.shipment,
    });
    store.set(`Companies/${cc}/CarrierContracts/CJ`, { active: true, approval: 'APPROVED', in_flight: 0, issuer: 'goodsflow', ...customData.contract });
    store.set('SystemConfig/UsagePricing', { waybill_issue: { charging_enabled: false }, ...customData.pricing });
    store.set('System_Config/MasterAPIs', { kill_switches: { parcel_issue: true }, ...customData.masterApis });
    store.set('system_config/global_apis', { goodsflow_api_key: 'test-key', parcel_mode: 'test', ...customData.globalApis });
    store.set(`Companies/${cc}`, { ai_token_balance: 10000, ...customData.company });

    const makeDocRef = (path: string, id: string): any => ({
      path, id,
      get: async () => ({ exists: store.get(path) !== undefined, data: () => store.get(path) || {} }),
      collection: (sub: string) => ({
        doc: (subId: string) => makeDocRef(`${path}/${sub}/${subId}`, subId),
        where: () => ({ isQuery: true, get: async () => ({ docs: customData.dupDocs || [] }) }),
      }),
    });

    return {
      store,
      collection: (col: string) => ({ doc: (id: string) => makeDocRef(`${col}/${id}`, id) }),
      doc: (p: string) => makeDocRef(p, p.split('/').pop() || ''),
      runTransaction: async (fn: any) => {
        const strictTx = new StrictTransaction({
          get: async (ref: any) => {
            if (ref && (typeof ref.where === 'function' || ref?.isQuery)) return { exists: true, docs: customData.dupDocs || [] };
            const path = ref.path || ref;
            const data = store.get(path);
            const id = ref.id || (typeof path === 'string' ? path.split('/').pop() : '');
            return { id, exists: data !== undefined, docs: [], data: () => data || {} };
          },
          set: (ref: any, data: any, opts?: any) => {
            const path = ref.path || ref;
            const cur = store.get(path) || {};
            store.set(path, opts?.merge ? { ...cur, ...data } : data);
          },
          update: (ref: any, data: any) => {
            const path = ref.path || ref;
            const cur = store.get(path) || {};
            store.set(path, { ...cur, ...data });
          },
        });
        return fn(strictTx);
      },
    };
  };

  it('K1: call_started_at이 기록된 상태에서 재진입 시 다시 부르지 않고 CALL_INTERRUPTED로 종결한다', async () => {
    const db = createMockDb();
    let issueCalls = 0;
    const mockIssuer = {
      id: 'mock', finalityMinutes: 120, checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => { issueCalls++; return { ok: true as const, trackingNumber: '68912345678' }; },
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }), cancel: async () => ({ ok: true as const }),
    };

    // Pre-set issue doc with call_started_at in store
    const key = 'callstart-key-1234';
    // First run reserves and starts call
    const res = await issueParcel(db, actor, input, key, { nowMs: 1000, selectIssuerFn: () => mockIssuer as any });
    expect(res.status).toBe(200);
    expect(issueCalls).toBe(1);

    // Simulate replay where call_started_at is set but state is still PENDING
    const issueId = res.body.results[0].issue_id;
    db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`).state = 'PENDING';
    db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`).call_started_at = 1050;
    db.store.get(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_` + res.body.results[0].issue_id.split('_')[0]).state = 'PARTIAL';

    const replayRes = await issueParcel(db, actor, input, key, { nowMs: 2000, selectIssuerFn: () => mockIssuer as any });
    expect(issueCalls).toBe(1); // Not called again!
    expect(replayRes.body.results[0].state).toBe('UNKNOWN');
    expect(replayRes.body.results[0].error_code).toBe('CALL_INTERRUPTED');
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
    const db = createMockDb({
      shipment: { waybills: waybills20, parcel_issue_pending: 1 },
      issue: { state: 'PENDING', carrier_code: 'CJ', shipment_id: 'ship-1', op_key: 'k7-op' },
    });
    db.store.set(`Companies/${cc}/WaybillIssues/k7-issue`, { state: 'PENDING', carrier_code: 'CJ', shipment_id: 'ship-1', op_key: 'k7-op' });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_k7-op`, { operation: 'parcel_issue', schema: 'parcel_v1', state: 'PENDING', issue_ids: ['k7-issue'] });

    const res = await finalizeBox(db, actor, {
      cc, issueId: 'k7-issue', result: { ok: true, trackingNumber: '68999999999', issueRef: 'k7-ref' }, nowMs: 1000,
    });
    expect(res.state).toBe('ORPHAN');
  });

  it('K8: 같은 출하에 동일 송장번호가 다른 issueId로 있으면 UNKNOWN(DUPLICATE_TRACKING_IN_SHIPMENT)', async () => {
    const db = createMockDb({
      shipment: { waybills: [{ carrier_code: 'CJ', tracking_number: '68912345678', issue_id: 'other-issue' }], parcel_issue_pending: 1 },
    });
    db.store.set(`Companies/${cc}/WaybillIssues/k8-issue`, { state: 'PENDING', carrier_code: 'CJ', shipment_id: 'ship-1', op_key: 'k8-op' });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_k8-op`, { operation: 'parcel_issue', schema: 'parcel_v1', state: 'PENDING', issue_ids: ['k8-issue'] });

    const res = await finalizeBox(db, actor, {
      cc, issueId: 'k8-issue', result: { ok: true, trackingNumber: '68912345678', issueRef: 'k8-ref' }, nowMs: 1000,
    });
    expect(res.state).toBe('UNKNOWN');
    expect(res.error_code).toBe('DUPLICATE_TRACKING_IN_SHIPMENT');
  });

  it('K9: 환불 결과가 refunded:true가 아니면 REFUND_INVARIANT_BROKEN 예외를 던진다', async () => {
    const db = createMockDb({ shipment: { parcel_issue_pending: 1 }, contract: { in_flight: 1 } });
    db.store.set(`Companies/${cc}/WaybillIssues/k9-issue`, {
      state: 'PENDING', carrier_code: 'CJ', shipment_id: 'ship-1', op_key: 'k9-op', charged_coins: 100, coin_ledger_id: 'ledger-k9',
    });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_k9-op`, { operation: 'parcel_issue', schema: 'parcel_v1', state: 'PENDING', issue_ids: ['k9-issue'] });
    // System_Idempotency_Logs/usage_waybill_issue_k9-issue already refunded
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/usage_waybill_issue_k9-issue`, { charge: { refunded: true } });

    await expect(finalizeBox(db, actor, {
      cc, issueId: 'k9-issue', result: { ok: false, retryable: false, code: 'FAIL', message: '실패' }, nowMs: 1000,
    })).rejects.toThrow('REFUND_INVARIANT_BROKEN');
  });

  it('K10: 원장 상태가 PROCESSING이 아니면 송장을 붙이지 않고 UNKNOWN(LEDGER_STATE_MISMATCH)으로 종결한다', async () => {
    const db = createMockDb();
    db.store.set(`Companies/${cc}/WaybillIssues/k10-issue`, {
      state: 'PENDING', carrier_code: 'CJ', shipment_id: 'ship-1', op_key: 'k10-op', coin_ledger_id: 'ledger-k10',
    });
    db.store.set(`Companies/${cc}/CoinTransactions/ledger-k10`, { status: 'REFUNDED' });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_k10-op`, { operation: 'parcel_issue', schema: 'parcel_v1', state: 'PENDING', issue_ids: ['k10-issue'] });

    const res = await finalizeBox(db, actor, {
      cc, issueId: 'k10-issue', result: { ok: true, trackingNumber: '68912345678', issueRef: 'k10-ref' }, nowMs: 1000,
    });
    expect(res.state).toBe('UNKNOWN');
    expect(res.error_code).toBe('LEDGER_STATE_MISMATCH');
  });
});
