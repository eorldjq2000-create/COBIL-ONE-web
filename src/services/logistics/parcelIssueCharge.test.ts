import { describe, it, expect } from 'vitest';
import { chargeBoxes } from './parcelIssueCharge';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';

describe('parcelIssueCharge', () => {
  const cc = 'COMP01';
  const actor = { uid: 'user-1', company_code: cc };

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

    const makeDocRef = (path: string, id: string): any => ({
      path, id,
      collection: (sub: string) => ({
        doc: (subId: string) => makeDocRef(`${path}/${sub}/${subId}`, subId),
        where: () => ({ isQuery: true, get: async () => ({ docs: [] }) }),
      }),
    });

    return {
      store,
      collection: (col: string) => ({ doc: (id: string) => makeDocRef(`${col}/${id}`, id) }),
      runTransaction: async (fn: any) => {
        const strictTx = new StrictTransaction({
          get: async (ref: any) => {
            if (ref && (typeof ref.where === 'function' || ref?.isQuery)) return { exists: true, docs: [] };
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
