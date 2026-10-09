import { describe, it, expect } from 'vitest';
import { reserveIssue } from './parcelIssueReserve';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import { opKey } from '@/lib/logistics/idempotencyKey';
import type { IssueInput } from '@/lib/logistics/parcel/issueInput';

describe('parcelIssueReserve', () => {
  const cc = 'COMP01';
  const actor = { uid: 'user-1', company_code: cc, userData: { role: 'admin' } };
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
      order_status: 'READY', shipment_no: 'SH-001', branch_uid: 'br-hq',
      parcel_issue_pending: 0, waybills: [], ...customData.shipment,
    });
    store.set(`Companies/${cc}/CarrierContracts/CJ`, {
      active: true, approval: 'APPROVED', issuer: 'goodsflow', in_flight: 0, ...customData.contract,
    });
    store.set('SystemConfig/UsagePricing', { waybill_issue: { charging_enabled: false }, ...customData.pricing });
    store.set('System_Config/MasterAPIs', { kill_switches: { parcel_issue: true }, ...customData.masterApis });
    store.set(`Companies/${cc}`, { ai_token_balance: 10000, ...customData.company });

    const makeDocRef = (path: string, id: string): any => ({
      path, id,
      collection: (sub: string) => ({
        doc: (subId: string) => makeDocRef(`${path}/${sub}/${subId}`, subId),
        where: () => ({ isQuery: true, get: async () => ({ docs: [] }) }),
      }),
    });

    function assertNoUndef(obj: any, path = '') {
      if (obj === undefined) throw new Error(`Firestore value cannot be undefined at ${path}`);
      if (obj && typeof obj === 'object') {
        for (const [k, v] of Object.entries(obj)) assertNoUndef(v, path ? `${path}.${k}` : k);
      }
    }

    return {
      store,
      collection: (col: string) => ({ doc: (id: string) => makeDocRef(`${col}/${id}`, id) }),
      runTransaction: async (fn: any) => {
        const strictTx = new StrictTransaction({
          get: async (ref: any) => {
            if (ref && ('where' in ref || ref?.isQuery)) return { exists: true, docs: [] };
            const path = ref.path || ref;
            const data = store.get(path);
            return { exists: data !== undefined, docs: [], data: () => data || {} };
          },
          set: (ref: any, data: any, opts?: any) => {
            assertNoUndef(data);
            const path = ref.path || ref;
            const cur = store.get(path) || {};
            store.set(path, opts?.merge ? { ...cur, ...data } : data);
          },
        });
        return fn(strictTx);
      },
    };
  };

  it('정상 예약 시 2개의 PENDING 발행 건을 생성하고 카운터를 누적 전이한다', async () => {
    const db = createMockDb();
    const key = 'test-key-1234567890';
    const oKey = opKey(cc, 'parcel_issue', key);
    const res = await reserveIssue(db, actor, input, { opKey: oKey, requestHash: 'hash-1', nowMs: 1000 });

    expect(res.issueIds.length).toBe(2);
    expect(res.issueIds[0]).toBe(`${oKey}_1`);
    expect(res.issueIds[1]).toBe(`${oKey}_2`);

    const issue1 = db.store.get(`Companies/${cc}/WaybillIssues/${oKey}_1`);
    expect(issue1.state).toBe('PENDING');
    expect(issue1.vendor_order_no).toMatch(/^C[a-f0-9]{24}01$/);
    expect(issue1.recipient.name).toBe('홍길동');
    expect(issue1.recipient.address_detail).toBeNull();

    const contract = db.store.get(`Companies/${cc}/CarrierContracts/CJ`);
    expect(contract.in_flight).toBe(2);
    const shipment = db.store.get(`Companies/${cc}/Shipments/ship-1`);
    expect(shipment.parcel_issue_pending).toBe(2);
  });

  it('새 키인데 출하에 미확정 발행(parcel_issue_pending > 0)이 있으면 409 ISSUE_UNRESOLVED', async () => {
    const db = createMockDb({ shipment: { parcel_issue_pending: 1 } });
    const oKey = opKey(cc, 'parcel_issue', 'new-key-1234567890');
    await expect(reserveIssue(db, actor, input, { opKey: oKey, requestHash: 'hash-1', nowMs: 1000 }))
      .rejects.toMatchObject({ status: 409, code: 'ISSUE_UNRESOLVED' });
  });

  it('계약 in_flight + n > 50이면 409 CONTRACT_BUSY', async () => {
    const db = createMockDb({ contract: { in_flight: 49 } });
    const oKey = opKey(cc, 'parcel_issue', 'busy-key-1234567890');
    await expect(reserveIssue(db, actor, input, { opKey: oKey, requestHash: 'hash-1', nowMs: 1000 }))
      .rejects.toMatchObject({ status: 409, code: 'CONTRACT_BUSY' });
  });

  it('긴급 차단이 꺼져 있으면(false) 503 PARCEL_ISSUE_PAUSED', async () => {
    const db = createMockDb({ masterApis: { kill_switches: { parcel_issue: false } } });
    const oKey = opKey(cc, 'parcel_issue', 'pause-key-1234567890');
    await expect(reserveIssue(db, actor, input, { opKey: oKey, requestHash: 'hash-1', nowMs: 1000 }))
      .rejects.toMatchObject({ status: 503, code: 'PARCEL_ISSUE_PAUSED' });
  });

  it('요금 켜짐 + 코인 부족 시 402 INSUFFICIENT_COINS', async () => {
    const db = createMockDb({
      pricing: { waybill_issue: { charging_enabled: true, included_per_month: 0, coins_per_extra: 100 } },
      company: { ai_token_balance: 50 },
    });
    const oKey = opKey(cc, 'parcel_issue', 'coin-key-1234567890');
    await expect(reserveIssue(db, actor, input, { opKey: oKey, requestHash: 'hash-1', nowMs: 1000 }))
      .rejects.toMatchObject({ status: 402, code: 'INSUFFICIENT_COINS' });
  });
});
