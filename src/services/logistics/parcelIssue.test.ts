import { describe, it, expect, vi } from 'vitest';
import { issueParcel } from './parcelIssue';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import type { IssueInput } from '@/lib/logistics/parcel/issueInput';

describe('parcelIssue orchestrator', () => {
  const cc = 'COMP01';
  const actor = { uid: 'user-1', company_code: cc, userData: { role: 'admin', branch: 'br-hq' } };
  const input: IssueInput = {
    shipment_id: 'ship-1',
    carrier_code: 'CJ',
    recipient: { name: '홍길동', phone: '01012345678', zip: '06234', address: '서울시 강남구 테헤란로 123' },
    parcel: { item_name: '테스트 상품', size: 'M' },
    boxes: 2,
  };

  const createMockDb = (customData: Record<string, any> = {}) => {
    const store = new Map<string, any>();
    store.set(`Companies/${cc}/Shipments/ship-1`, {
      order_status: 'READY', status: 'READY', branch_uid: 'br-hq', parcel_issue_pending: 0, waybills: [], ...customData.shipment,
    });
    store.set(`Companies/${cc}/CarrierContracts/CJ`, {
      active: true, approval: 'APPROVED', issuer: 'goodsflow', in_flight: 0, ...customData.contract,
    });
    store.set('SystemConfig/UsagePricing', { waybill_issue: { charging_enabled: false }, ...customData.pricing });
    store.set('System_Config/MasterAPIs', { kill_switches: { parcel_issue: true }, ...customData.masterApis });
    store.set('system_config/global_apis', { goodsflow_api_key: 'test-key', parcel_mode: 'test', ...customData.globalApis });
    store.set(`Companies/${cc}`, { ai_token_balance: 10000, ...customData.company });

    const makeDocRef = (path: string, id: string): any => ({
      path, id,
      get: async () => {
        const d = store.get(path);
        return { exists: d !== undefined, data: () => d || {} };
      },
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

  it('2박스 성공 시 ISSUED 2건과 송장 2개가 생성되고 카운터가 0으로 복귀한다', async () => {
    const db = createMockDb();
    let issueCallCount = 0;
    const mockIssuer = {
      id: 'mock', finalityMinutes: 120,
      checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async (req: any) => {
        issueCallCount++;
        return { ok: true as const, trackingNumber: `6891234567${issueCallCount}`, issueRef: `REF-${issueCallCount}` };
      },
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }),
      cancel: async () => ({ ok: true as const }),
    };

    const res = await issueParcel(db, actor, input, 'valid-key-1234567890', {
      nowMs: 1000,
      selectIssuerFn: () => mockIssuer as any,
    });

    expect(res.status).toBe(200);
    expect(res.body.results.length).toBe(2);
    expect(res.body.results.every((r: any) => r.state === 'ISSUED')).toBe(true);

    const ship = db.store.get(`Companies/${cc}/Shipments/ship-1`);
    expect(ship.waybills.length).toBe(2);
    expect(ship.parcel_issue_pending).toBe(0);

    const contract = db.store.get(`Companies/${cc}/CarrierContracts/CJ`);
    expect(contract.in_flight).toBe(0);
  });

  it('MOCK-FAIL 시 FAILED로 종결되고 카운터가 0으로 복귀한다', async () => {
    const db = createMockDb();
    const failIssuer = {
      id: 'mock', finalityMinutes: 120,
      checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => ({ ok: false as const, code: 'VENDOR_FAIL', message: '접수 실패' }),
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }),
      cancel: async () => ({ ok: true as const }),
    };

    const res = await issueParcel(db, actor, input, 'fail-key-1234567890', {
      nowMs: 1000,
      selectIssuerFn: () => failIssuer as any,
    });

    expect(res.status).toBe(200);
    expect(res.body.results.every((r: any) => r.state === 'FAILED')).toBe(true);

    const contract = db.store.get(`Companies/${cc}/CarrierContracts/CJ`);
    expect(contract.in_flight).toBe(0);
  });

  it('MOCK-TIMEOUT 시 UNKNOWN으로 종결되고 카운터가 유지된다', async () => {
    const db = createMockDb();
    const timeoutIssuer = {
      id: 'mock', finalityMinutes: 120,
      checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => ({ ok: 'unknown' as const, code: 'TIMEOUT' }),
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }),
      cancel: async () => ({ ok: true as const }),
    };

    const res = await issueParcel(db, actor, input, 'time-key-1234567890', {
      nowMs: 1000,
      selectIssuerFn: () => timeoutIssuer as any,
    });

    expect(res.status).toBe(200);
    expect(res.body.results.every((r: any) => r.state === 'UNKNOWN')).toBe(true);

    const contract = db.store.get(`Companies/${cc}/CarrierContracts/CJ`);
    expect(contract.in_flight).toBe(2);
    const ship = db.store.get(`Companies/${cc}/Shipments/ship-1`);
    expect(ship.parcel_issue_pending).toBe(2);
  });

  it('같은 키 같은 본문 재요청 시 업체 호출 0회이고 같은 응답을 반환한다', async () => {
    const db = createMockDb();
    let issueCalls = 0;
    const mockIssuer = {
      id: 'mock', finalityMinutes: 120,
      checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => {
        issueCalls++;
        return { ok: true as const, trackingNumber: `6891234567${issueCalls}`, issueRef: `REF-${issueCalls}` };
      },
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }),
      cancel: async () => ({ ok: true as const }),
    };

    const key = 'replay-key-123456789';
    const res1 = await issueParcel(db, actor, input, key, { nowMs: 1000, selectIssuerFn: () => mockIssuer as any });
    expect(issueCalls).toBe(2);

    const res2 = await issueParcel(db, actor, input, key, { nowMs: 2000, selectIssuerFn: () => mockIssuer as any });
    expect(issueCalls).toBe(2); // no additional calls!
    expect(res2.body.results).toEqual(res1.body.results);
  });

  it('같은 키 다른 본문 요청 시 409 IDEMPOTENCY_KEY_REUSED', async () => {
    const db = createMockDb();
    const key = 'reused-key-12345678';
    await issueParcel(db, actor, input, key, { nowMs: 1000 });

    const diffInput = { ...input, boxes: 1 };
    await expect(issueParcel(db, actor, diffInput, key, { nowMs: 2000 }))
      .rejects.toMatchObject({ status: 409, code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('권한이 viewer이면 403 PARCEL_FORBIDDEN', async () => {
    const db = createMockDb();
    const viewerActor = { ...actor, userData: { role: 'viewer' } };
    await expect(issueParcel(db, viewerActor, input, 'perm-key-1234567890'))
      .rejects.toMatchObject({ status: 403, code: 'PARCEL_FORBIDDEN' });
  });
});
