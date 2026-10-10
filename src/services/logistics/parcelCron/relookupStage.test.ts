import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runRelookupStage, type RelookupStageDeps } from './relookupStage';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import type { WaybillIssuer } from '@/lib/logistics/issue/issuer';

interface MockDoc {
  state: string; was_unknown?: boolean; relookup_at?: number | null; recover_next_at?: number | null;
  finalized_at?: number; carrier_code?: string; shipment_id?: string; vendor_order_no?: string;
  tracking_number?: string; issue_ref?: string;
}

function createStrictDb(initialDocs: Record<string, MockDoc>, onBLimit?: (limit: number) => void) {
  const store = new Map<string, any>(Object.entries(initialDocs));
  const makeRef = (p: string): any => ({
    path: p, id: p.split('/').pop() || '',
    parent: { id: p.split('/')[2] || 'WaybillIssues', parent: { id: p.split('/')[1] || 'CO01', parent: { id: 'Companies' } } },
    get: async () => ({ id: p.split('/').pop() || '', exists: store.has(p), data: () => store.get(p) || {} }),
    collection: (sub: string) => ({ doc: (id: string) => makeRef(`${p}/${sub}/${id}`) }),
    update: async (updates: any) => store.set(p, { ...(store.get(p) || {}), ...updates }),
  });
  let txLock = Promise.resolve();
  return {
    store,
    collection: (col: string) => ({ doc: (id: string) => makeRef(`${col}/${id}`) }),
    collectionGroup: (_cg: string) => ({
      where: (f1: string, op1: string, v1: any) => {
        if (f1 === 'relookup_at') {
          return {
            orderBy: () => ({
              limit: (lim: number) => ({
                get: async () => {
                  const docs = Array.from(store.entries())
                    .filter(([p, d]) => p.includes('WaybillIssues') && typeof d.relookup_at === 'number' && d.relookup_at <= v1)
                    .slice(0, lim)
                    .map(([p]) => ({ id: p.split('/').pop() || '', ref: makeRef(p) }));
                  return { docs };
                },
              }),
            }),
          };
        }
        return {
          where: (_f2: string, _op2: string, maxVal: number) => ({
            orderBy: () => ({
              limit: (lim: number) => {
                if (onBLimit) onBLimit(lim);
                return {
                  get: async () => {
                    const docs = Array.from(store.entries())
                      .filter(([p, d]) => p.includes('WaybillIssues') && d.state === 'ORPHAN' && typeof d.recover_next_at === 'number' && d.recover_next_at <= maxVal)
                      .slice(0, lim)
                      .map(([p]) => ({ id: p.split('/').pop() || '', ref: makeRef(p) }));
                    return { docs };
                  },
                };
              },
            }),
          }),
        };
      },
    }),
    runTransaction: async (fn: any) => {
      const next = txLock.then(async () => fn(new StrictTransaction({
        get: async (r: any) => {
          const p = r?.path || r;
          const cur = store.get(p);
          return { id: p.split('/').pop() || '', exists: store.has(p), data: () => (cur ? { ...cur } : {}) };
        },
        update: (r: any, d: any) => store.set(r?.path || r, { ...(store.get(r?.path || r) || {}), ...d }),
        set: (r: any, d: any, o?: any) => store.set(r?.path || r, o?.merge ? { ...(store.get(r?.path || r) || {}), ...d } : d),
      })));
      txLock = next.catch(() => {});
      return next;
    },
  };
}

function makeIssuer(lookup = vi.fn(), cancel = vi.fn().mockResolvedValue({ ok: true })): WaybillIssuer {
  return { id: 'mock', finalityMinutes: 0, checkContract: vi.fn(), issue: vi.fn(), lookup, cancel };
}

describe('relookupStage unit tests', () => {
  const cc = 'CO01';
  const nowMs = 10000000;
  const ctx = (db: any) => ({ db, nowMs, deadlineMs: Date.now() + 10000, budgetMs: 10000 });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 업체에 있음 -> ORPHAN, issue_ref 저장, relookup_at null, 알림 1회', async () => {
    const p = `Companies/${cc}/WaybillIssues/iss1`;
    const db = createStrictDb({
      [p]: { state: 'FAILED', was_unknown: true, relookup_at: nowMs - 100, carrier_code: 'CJ', shipment_id: 'sh1', vendor_order_no: 'V1' },
      [`Companies/${cc}/Shipments/sh1`]: { parcel_issue_pending: 0 } as any,
      [`Companies/${cc}/CarrierContracts/CJ`]: { in_flight: 0 } as any,
    });
    const notifyFoundMock = vi.fn();
    const deps: RelookupStageDeps = {
      issuer: makeIssuer(vi.fn().mockResolvedValue({ ok: true, trackingNumber: '689123456789', issueRef: 'REF1' })),
      providerCtx: {} as any, notifyOrphanFound: notifyFoundMock,
    };
    const res = await runRelookupStage(ctx(db), deps);
    expect(res.processed).toBe(1);
    const doc = db.store.get(p);
    expect(doc.state).toBe('ORPHAN');
    expect(doc.tracking_number).toBe('689123456789');
    expect(doc.issue_ref).toBe('REF1');
    expect(doc.relookup_at).toBeNull();
    expect(notifyFoundMock).toHaveBeenCalledWith(cc, 'iss1', '689123456789');
  });

  it('2. 없음 + 23시간 -> +2시간', async () => {
    const p = `Companies/${cc}/WaybillIssues/iss2`;
    const db = createStrictDb({
      [p]: { state: 'FAILED', was_unknown: true, relookup_at: nowMs - 100, finalized_at: nowMs - 23 * 3600 * 1000, carrier_code: 'CJ', vendor_order_no: 'V2' },
    });
    const res = await runRelookupStage(ctx(db), {
      issuer: makeIssuer(vi.fn().mockResolvedValue({ ok: false, code: 'NOT_FOUND' })), providerCtx: {} as any,
    });
    expect(res.processed).toBe(1);
    expect(db.store.get(p).relookup_at).toBe(nowMs + 2 * 3600 * 1000);
  });

  it('3. 없음 + 25시간 -> null', async () => {
    const p = `Companies/${cc}/WaybillIssues/iss3`;
    const db = createStrictDb({
      [p]: { state: 'FAILED', was_unknown: true, relookup_at: nowMs - 100, finalized_at: nowMs - 25 * 3600 * 1000, carrier_code: 'CJ', vendor_order_no: 'V3' },
    });
    const res = await runRelookupStage(ctx(db), {
      issuer: makeIssuer(vi.fn().mockResolvedValue({ ok: false, code: 'NOT_FOUND' })), providerCtx: {} as any,
    });
    expect(res.processed).toBe(1);
    expect(db.store.get(p).relookup_at).toBeNull();
  });

  it('4. 리스 중 다른 실행이 이미 처리(두 번째 트랜잭션에서 상태가 ORPHAN) -> 쓰기 0, 알림 0, skipped', async () => {
    const p = `Companies/${cc}/WaybillIssues/iss4`;
    const db = createStrictDb({
      [p]: { state: 'FAILED', was_unknown: true, relookup_at: nowMs - 100, carrier_code: 'CJ', shipment_id: 'sh1', vendor_order_no: 'V4' },
      [`Companies/${cc}/Shipments/sh1`]: { parcel_issue_pending: 0 } as any,
      [`Companies/${cc}/CarrierContracts/CJ`]: { in_flight: 0 } as any,
    });
    const notifyFoundMock = vi.fn();
    const lookupMock = vi.fn().mockImplementation(async () => {
      db.store.get(p).state = 'ORPHAN';
      return { ok: true, trackingNumber: '689123456789', issueRef: 'REF1' };
    });
    const res = await runRelookupStage(ctx(db), {
      issuer: makeIssuer(lookupMock), providerCtx: {} as any, notifyOrphanFound: notifyFoundMock,
    });
    expect(res.skipped).toBe(1);
    expect(notifyFoundMock).toHaveBeenCalledTimes(0);
  });

  it('5. 업체 호출이 시간 초과 -> +2시간, 다음 항목 계속', async () => {
    const p = `Companies/${cc}/WaybillIssues/iss5`;
    const db = createStrictDb({
      [p]: { state: 'FAILED', was_unknown: true, relookup_at: nowMs - 100, carrier_code: 'CJ', vendor_order_no: 'V5' },
    });
    const slowLookup = vi.fn().mockImplementation(() => new Promise((r) => setTimeout(r, 2000)));
    const res = await runRelookupStage({ db, nowMs, deadlineMs: Date.now() + 1050, budgetMs: 1050 }, {
      issuer: makeIssuer(slowLookup), providerCtx: {} as any,
    });
    expect(db.store.get(p).relookup_at).toBe(nowMs + 2 * 3600 * 1000);
    expect(res.processed).toBe(1);
  });

  it('6. was_unknown false 인 FAILED -> 업체 호출 0', async () => {
    const p = `Companies/${cc}/WaybillIssues/iss6`;
    const db = createStrictDb({
      [p]: { state: 'FAILED', was_unknown: false, relookup_at: nowMs - 100, carrier_code: 'CJ', vendor_order_no: 'V6' },
    });
    const lookupMock = vi.fn();
    const res = await runRelookupStage(ctx(db), { issuer: makeIssuer(lookupMock), providerCtx: {} as any });
    expect(lookupMock).toHaveBeenCalledTimes(0);
    expect(res.skipped).toBe(1);
  });

  it('7. ⓐ 15건이면 ⓑ limit 5', async () => {
    const initialDocs: Record<string, MockDoc> = {};
    for (let i = 0; i < 15; i++) {
      initialDocs[`Companies/${cc}/WaybillIssues/iss_a_${i}`] = {
        state: 'FAILED', was_unknown: true, relookup_at: nowMs - 100, carrier_code: 'CJ', vendor_order_no: `VA_${i}`,
      };
    }
    let capturedBLimit = 0;
    const db = createStrictDb(initialDocs, (lim) => { capturedBLimit = lim; });
    const res = await runRelookupStage(ctx(db), {
      issuer: makeIssuer(vi.fn().mockResolvedValue({ ok: false, code: 'NOT_FOUND' })), providerCtx: {} as any,
    });
    expect(res.processed).toBe(15);
    expect(capturedBLimit).toBe(5);
  });
});
