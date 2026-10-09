import { describe, it, expect } from 'vitest';
import { issueParcel } from '@/services/logistics/parcelIssue';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import type { IssueInput } from '@/lib/logistics/parcel/issueInput';

describe('Logistics Parcel Concurrency Tests', () => {
  const cc = 'COMP01';
  const actor = { uid: 'user-1', company_code: cc, userData: { role: 'admin', branch: 'br-hq' } };
  const input: IssueInput = {
    shipment_id: 'ship-conc-1',
    carrier_code: 'CJ',
    recipient: { name: '홍길동', phone: '01012345678', zip: '06234', address: '서울 강남구 역삼동' },
    parcel: { item_name: '동시성 테스트 상품', size: 'M' },
    boxes: 1,
  };

  const createMockDb = () => {
    const store = new Map<string, any>();
    store.set(`Companies/${cc}/Shipments/ship-conc-1`, {
      order_status: 'READY', status: 'READY', branch_uid: 'br-hq', parcel_issue_pending: 0, waybills: [],
    });
    store.set(`Companies/${cc}/CarrierContracts/CJ`, {
      active: true, approval: 'APPROVED', in_flight: 0, issuer: 'mock',
    });
    store.set('SystemConfig/UsagePricing', { waybill_issue: { charging_enabled: false } });
    store.set('System_Config/MasterAPIs', { kill_switches: { parcel_issue: true } });
    store.set('system_config/global_apis', { goodsflow_api_key: 'test-key', parcel_mode: 'test' });
    store.set(`Companies/${cc}`, { ai_token_balance: 10000 });

    const makeDocRef = (path: string, id: string): any => ({
      path, id,
      get: async () => ({ exists: store.get(path) !== undefined, data: () => store.get(path) || {} }),
      collection: (sub: string) => ({
        doc: (subId: string) => makeDocRef(`${path}/${sub}/${subId}`, subId),
        where: () => ({ isQuery: true, get: async () => ({ docs: [] }) }),
      }),
    });

    let runningTx = Promise.resolve();

    return {
      store,
      collection: (col: string) => ({ doc: (id: string) => makeDocRef(`${col}/${id}`, id) }),
      doc: (p: string) => makeDocRef(p, p.split('/').pop() || ''),
      runTransaction: async (fn: any) => {
        const prev = runningTx;
        let resolveNext: () => void = () => {};
        runningTx = new Promise((r) => { resolveNext = r; });
        await prev;

        try {
          const strictTx = new StrictTransaction({
            get: async (ref: any) => {
              if (ref && (typeof ref.where === 'function' || ref?.isQuery)) return { exists: true, docs: [] };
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
          return await fn(strictTx);
        } finally {
          resolveNext();
        }
      },
    };
  };

  it('동일 키로 2개 동시 요청 시 예약 1회 및 업체 호출 박스당 1회만 발생한다', async () => {
    const db = createMockDb();
    let issueCalls = 0;
    const mockIssuer = {
      id: 'mock', finalityMinutes: 120, checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => {
        issueCalls++;
        return { ok: true as const, trackingNumber: '68912345678' };
      },
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }),
      cancel: async () => ({ ok: true as const }),
    };

    const key = 'conc-same-key-12345';
    const [res1, res2] = await Promise.all([
      issueParcel(db, actor, input, key, { nowMs: 1000, selectIssuerFn: () => mockIssuer as any }),
      issueParcel(db, actor, input, key, { nowMs: 1000, selectIssuerFn: () => mockIssuer as any }),
    ]);

    expect(issueCalls).toBe(1);
    expect([res1.status, res2.status].sort()).toEqual([200, 202]);

    const ship = db.store.get(`Companies/${cc}/Shipments/ship-conc-1`);
    expect(ship.waybills.length).toBe(1);
    expect(ship.parcel_issue_pending).toBe(0);
  });

  it('서로 다른 키로 동일 출하에 동시 요청 시 1건만 예약되고 다른 1건은 409 거부된다', async () => {
    const db = createMockDb();
    let issueCalls = 0;
    const mockIssuer = {
      id: 'mock', finalityMinutes: 120, checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => {
        issueCalls++;
        return { ok: true as const, trackingNumber: '68999999999' };
      },
      lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }),
      cancel: async () => ({ ok: true as const }),
    };

    const key1 = 'conc-diff-key-11111';
    const key2 = 'conc-diff-key-22222';

    const p1 = issueParcel(db, actor, input, key1, { nowMs: 1000, selectIssuerFn: () => mockIssuer as any });
    const p2 = issueParcel(db, actor, input, key2, { nowMs: 1000, selectIssuerFn: () => mockIssuer as any });

    const results = await Promise.allSettled([p1, p2]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    expect(issueCalls).toBe(1);

    const err = (rejected[0] as PromiseRejectedResult).reason;
    expect(err.status).toBe(409);
    expect(['PARCEL_ISSUE_PENDING', 'ISSUE_UNRESOLVED']).toContain(err.code);
  });
});
