import { describe, it, expect } from 'vitest';
import { chargeBoxes } from './parcelIssueCharge';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';

describe('parcelIssueCharge', () => {
  const cc = 'COMP01';
  const actor = { uid: 'user-1', company_code: cc };

function assertNoUndef(obj: any, path = '') {
  if (obj === undefined) throw new Error(`Firestore value cannot be undefined at ${path}`);
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) assertNoUndef(v, path ? `${path}.${k}` : k);
  }
}
function isIncrement(val: any): boolean {
  return Boolean(val && typeof val === 'object' && (val.operand !== undefined || val.type === 'increment' || val.constructor?.name === 'NumericIncrementTransform'));
}
function getInc(val: any): number {
  return typeof val?.operand === 'number' ? val.operand : (typeof val?.value === 'number' ? val.value : 0);
}
function mergeData(dest: any, src: any) {
  for (const [k, v] of Object.entries(src)) {
    if (k.includes('.')) {
      const parts = k.split('.');
      let curr = dest;
      for (let i = 0; i < parts.length - 1; i++) {
        curr[parts[i]] = curr[parts[i]] && typeof curr[parts[i]] === 'object' ? curr[parts[i]] : {};
        curr = curr[parts[i]];
      }
      const last = parts[parts.length - 1];
      curr[last] = isIncrement(v) ? ((typeof curr[last] === 'number' ? curr[last] : 0) + getInc(v)) : v;
    } else if (isIncrement(v)) {
      dest[k] = (typeof dest[k] === 'number' ? dest[k] : 0) + getInc(v);
    } else if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) {
      dest[k] = dest[k] && typeof dest[k] === 'object' ? dest[k] : {};
      mergeData(dest[k], v);
    } else {
      dest[k] = v;
    }
  }
}

  const createMockDb = (customData: Record<string, any> = {}) => {
    const store = new Map<string, any>();
    store.set(`Companies/${cc}/CarrierContracts/CJ`, { active: true, approval: 'APPROVED', in_flight: 2, ...customData.contract });
    store.set(`Companies/${cc}/Shipments/ship-1`, { order_status: 'READY', parcel_issue_pending: 2, ...customData.shipment });
    store.set(`Companies/${cc}/WaybillIssues/issue-1`, { state: 'PENDING', carrier_code: 'CJ', shipment_id: 'ship-1', op_key: 'op-1', ...customData.issue1 });
    store.set(`Companies/${cc}/WaybillIssues/issue-2`, { state: 'PENDING', carrier_code: 'CJ', shipment_id: 'ship-1', op_key: 'op-1', ...customData.issue2 });
    store.set(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_op-1`, {
      operation: 'parcel_issue', schema: 'parcel_v1', state: 'PENDING', issue_ids: ['issue-1', 'issue-2'], ...customData.idemLog,
    });
    store.set('SystemConfig/UsagePricing', { waybill_issue: { charging_enabled: false }, ...customData.pricing });
    store.set(`Companies/${cc}`, { ai_token_balance: 10000, ...customData.company });

    let autoSeq = 1;
    const makeDocRef = (path: string, id: string): any => ({
      path, id,
      collection: (sub: string) => ({
        doc: (subId?: string) => {
          const actualId = subId || `auto_${autoSeq++}`;
          return makeDocRef(`${path}/${sub}/${actualId}`, actualId);
        },
        where: () => ({ isQuery: true, get: async () => ({ docs: [] }) }),
      }),
    });

    return {
      store,
      collection: (col: string) => ({
        doc: (id?: string) => {
          const actualId = id || `auto_${autoSeq++}`;
          return makeDocRef(`${col}/${actualId}`, actualId);
        },
      }),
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
            const next = opts?.merge ? JSON.parse(JSON.stringify(cur)) : {};
            mergeData(next, data);
            store.set(path, next);
          },
          update: (ref: any, data: any) => {
            assertNoUndef(data);
            const path = ref.path || ref;
            const cur = store.get(path) || {};
            const next = JSON.parse(JSON.stringify(cur));
            mergeData(next, data);
            store.set(path, next);
          },
        });
        return fn(strictTx);
      },
    };
  };

  it('요금이 꺼져 있으면(기본) COUNT_ONLY로 코인 차감 없이 발행 건을 갱신한다', async () => {
    const db = createMockDb();
    await chargeBoxes(db, actor, { cc, issueIds: ['issue-1', 'issue-2'], nowMs: 1000 });

    const i1 = db.store.get(`Companies/${cc}/WaybillIssues/issue-1`);
    expect(i1.charged_coins).toBe(0);
    expect(i1.coin_ledger_id).toBeNull();
    expect(i1.usage_month).toBeDefined();

    const i2 = db.store.get(`Companies/${cc}/WaybillIssues/issue-2`);
    expect(i2.charged_coins).toBe(0);
  });

  it('무료 포함량 경계(포함 100 중 99 사용)에서 2박스 차감 시 첫 박스 무료, 둘째 박스 차감', async () => {
    const db = createMockDb({
      pricing: { waybill_issue: { charging_enabled: true, included_per_month: 100, coins_per_extra: 50 } },
      company: { ai_token_balance: 1000 },
    });
    db.store.set(`Companies/${cc}/UsageMonthly/197001`, { waybill_issue: { included_used: 99 } });

    await chargeBoxes(db, actor, { cc, issueIds: ['issue-1', 'issue-2'], nowMs: 1000 });
    const i1 = db.store.get(`Companies/${cc}/WaybillIssues/issue-1`);
    expect(i1.charged_coins).toBe(0);
    const i2 = db.store.get(`Companies/${cc}/WaybillIssues/issue-2`);
    expect(i2.charged_coins).toBe(50);
  });

  it('차감 경합으로 두 번째 박스에서 잔액 부족 시 첫 박스를 환불하고 402를 던진다', async () => {
    const db = createMockDb({
      pricing: { waybill_issue: { charging_enabled: true, included_per_month: 0, coins_per_extra: 100 } },
      company: { ai_token_balance: 100 },
    });

    await expect(chargeBoxes(db, actor, { cc, issueIds: ['issue-1', 'issue-2'], nowMs: 1000 }))
      .rejects.toMatchObject({ status: 402, code: 'INSUFFICIENT_COINS' });

    const i1 = db.store.get(`Companies/${cc}/WaybillIssues/issue-1`);
    expect(i1.state).toBe('FAILED');
    expect(i1.error_code).toBe('INSUFFICIENT_COINS');
    const i2 = db.store.get(`Companies/${cc}/WaybillIssues/issue-2`);
    expect(i2.state).toBe('FAILED');

    const contract = db.store.get(`Companies/${cc}/CarrierContracts/CJ`);
    expect(contract.in_flight).toBe(0);
    const ship = db.store.get(`Companies/${cc}/Shipments/ship-1`);
    expect(ship.parcel_issue_pending).toBe(0);
  });
});
