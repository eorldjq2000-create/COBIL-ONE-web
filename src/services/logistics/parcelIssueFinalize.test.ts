import { describe, it, expect } from 'vitest';
import { finalizeBox } from './parcelIssueFinalize';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';

describe('parcelIssueFinalize', () => {
  const cc = 'COMP01';
  const actor = { uid: 'user-1', company_code: cc };

  const createMockDb = (customData: Record<string, any> = {}) => {
    const store = new Map<string, any>();
    store.set(`Companies/${cc}/CarrierContracts/CJ`, { active: true, approval: 'APPROVED', in_flight: 1, ...customData.contract });
    store.set(`Companies/${cc}/Shipments/ship-1`, { order_status: 'READY', status: 'READY', parcel_issue_pending: 1, waybills: [], client_id: 'client-1', ...customData.shipment });
    store.set(`Companies/${cc}/WaybillIssues/issue-1`, {
      state: 'PENDING', carrier_code: 'CJ', issuer: 'goodsflow', issue_env: 'test', shipment_id: 'ship-1', op_key: 'op-1',
      recipient: { name: '홍길동', phone: '01012345678', zip: '06234', address: '서울시 강남구 테헤란로 123' }, ...customData.issue,
    });
    store.set(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_op-1`, {
      operation: 'parcel_issue', schema: 'parcel_v1', state: 'PENDING', issue_ids: ['issue-1'], ...customData.idemLog,
    });

    const makeDocRef = (path: string, id: string): any => ({
      path, id,
      collection: (sub: string) => ({
        doc: (subId: string) => makeDocRef(`${path}/${sub}/${subId}`, subId),
        where: () => ({ isQuery: true, get: async () => ({ docs: customData.dupDocs || [] }) }),
      }),
    });

    return {
      store,
      collection: (col: string) => ({ doc: (id: string) => makeDocRef(`${col}/${id}`, id) }),
      runTransaction: async (fn: any) => {
        const strictTx = new StrictTransaction({
          get: async (ref: any) => {
            if (ref && ('where' in ref || ref?.isQuery)) return { exists: true, docs: customData.dupDocs || [] };
            const path = ref.path || ref;
            const data = store.get(path);
            return { exists: data !== undefined, docs: [], data: () => data || {} };
          },
          set: (ref: any, data: any) => {
            const path = ref.path || ref;
            const cur = store.get(path) || {};
            const next = { ...cur };
            for (const [k, v] of Object.entries(data)) {
              if (k.includes('.')) {
                const [top, sub] = k.split('.');
                next[top] = next[top] || {};
                const curVal = next[top][sub] || 0;
                const inc = (v as any)?.operand !== undefined ? (v as any).operand : (typeof v === 'number' ? v : 0);
                next[top][sub] = curVal + inc;
              } else {
                next[k] = v;
              }
            }
            store.set(path, next);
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

  it('성공 시 송장을 출하에 붙이고 ISSUED 상태로 전환하며 카운터를 차감한다', async () => {
    const db = createMockDb();
    const res = await finalizeBox(db, actor, {
      cc, issueId: 'issue-1', result: { ok: true, trackingNumber: '68912345678', issueRef: 'REF-001' }, nowMs: 1000,
    });
    expect(res.state).toBe('ISSUED');
    expect(res.tracking_number).toBe('68912345678');

    const issue = db.store.get(`Companies/${cc}/WaybillIssues/issue-1`);
    expect(issue.state).toBe('ISSUED');
    const ship = db.store.get(`Companies/${cc}/Shipments/ship-1`);
    expect(ship.parcel_issue_pending).toBe(0);
    expect(ship.waybills[0].tracking_number).toBe('68912345678');
    const contract = db.store.get(`Companies/${cc}/CarrierContracts/CJ`);
    expect(contract.in_flight).toBe(0);
  });

  it('거부 시 FAILED 상태로 닫고 카운터를 차감한다', async () => {
    const db = createMockDb();
    const res = await finalizeBox(db, actor, {
      cc, issueId: 'issue-1', result: { ok: false, retryable: false, code: 'VENDOR_REJECTED', message: '주소 불명' }, nowMs: 1000,
    });
    expect(res.state).toBe('FAILED');
    expect(res.error_code).toBe('VENDOR_REJECTED');
    const contract = db.store.get(`Companies/${cc}/CarrierContracts/CJ`);
    expect(contract.in_flight).toBe(0);
  });

  it('불명(타임아웃) 시 UNKNOWN 상태로 두고 카운터를 유지한다', async () => {
    const db = createMockDb();
    const res = await finalizeBox(db, actor, {
      cc, issueId: 'issue-1', result: { ok: 'unknown', code: 'TIMEOUT', message: '타임아웃' }, nowMs: 1000,
    });
    expect(res.state).toBe('UNKNOWN');
    const contract = db.store.get(`Companies/${cc}/CarrierContracts/CJ`);
    expect(contract.in_flight).toBe(1);
    const ship = db.store.get(`Companies/${cc}/Shipments/ship-1`);
    expect(ship.parcel_issue_pending).toBe(1);
  });

  it('다른 출하에 중복된 송장번호이면 UNKNOWN + DUPLICATE_TRACKING', async () => {
    const db = createMockDb({ dupDocs: [{ id: 'ship-other' }] });
    const res = await finalizeBox(db, actor, {
      cc, issueId: 'issue-1', result: { ok: true, trackingNumber: '68912345678', issueRef: 'ref-1' }, nowMs: 1000,
    });
    expect(res.state).toBe('UNKNOWN');
    expect(res.error_code).toBe('DUPLICATE_TRACKING');
  });

  it('확정 전 출하가 CANCELED로 바뀌었으면 ORPHAN으로 종결한다', async () => {
    const db = createMockDb({ shipment: { status: 'CANCELED', parcel_issue_pending: 1 } });
    const res = await finalizeBox(db, actor, {
      cc, issueId: 'issue-1', result: { ok: true, trackingNumber: '68912345678', issueRef: 'ref-1' }, nowMs: 1000,
    });
    expect(res.state).toBe('ORPHAN');
    const ship = db.store.get(`Companies/${cc}/Shipments/ship-1`);
    expect(ship.waybills?.length || 0).toBe(0);
  });

  it('유효하지 않은 송장번호(21자 MOCK-LONG 등)이면 UNKNOWN + VENDOR_NUMBER_INVALID', async () => {
    const db = createMockDb();
    const res = await finalizeBox(db, actor, {
      cc, issueId: 'issue-1', result: { ok: true, trackingNumber: '123456789012345678901', issueRef: 'ref-1' }, nowMs: 1000,
    });
    expect(res.state).toBe('UNKNOWN');
    expect(res.error_code).toBe('VENDOR_NUMBER_INVALID');
  });

  it('업체가 같은 출하에 중복된 번호를 주면(MOCK-DUP) UNKNOWN + DUPLICATE_TRACKING_IN_SHIPMENT', async () => {
    const db = createMockDb({
      shipment: { waybills: [{ carrier_code: 'CJ', tracking_number: '68912345678', issue_id: 'other-issue' }], parcel_issue_pending: 1 },
    });
    const res = await finalizeBox(db, actor, {
      cc, issueId: 'issue-1', result: { ok: true, trackingNumber: '68912345678', issueRef: 'ref-1' }, nowMs: 1000,
    });
    expect(res.state).toBe('UNKNOWN');
    expect(res.error_code).toBe('DUPLICATE_TRACKING_IN_SHIPMENT');
  });

  it('동일한 issue_id로 재성공 진입 시 ISSUED 상태와 송장을 정상 유지한다', async () => {
    const db = createMockDb({
      shipment: { waybills: [{ carrier_code: 'CJ', tracking_number: '68912345678', issue_id: 'issue-1' }], parcel_issue_pending: 1 },
    });
    const res = await finalizeBox(db, actor, {
      cc, issueId: 'issue-1', result: { ok: true, trackingNumber: '68912345678', issueRef: 'ref-1' }, nowMs: 1000,
    });
    expect(res.state).toBe('ISSUED');
  });

  it('preCall이 true이고 call_started_at이 있으면 UNKNOWN(CALL_INTERRUPTED)로 변경하고 환불하지 않는다', async () => {
    const db = createMockDb({
      issue: { call_started_at: 1000, state: 'PENDING', carrier_code: 'CJ', shipment_id: 'ship-1', op_key: 'op-1', charged_coins: 100, coin_ledger_id: 'led-1' },
    });
    const res = await finalizeBox(db, actor, {
      cc, issueId: 'issue-1', result: { ok: false, retryable: false, code: 'BUDGET', message: '예산 초과' }, nowMs: 1000, preCall: true,
    });
    expect(res.state).toBe('UNKNOWN');
    expect(res.error_code).toBe('CALL_INTERRUPTED');
  });
});
