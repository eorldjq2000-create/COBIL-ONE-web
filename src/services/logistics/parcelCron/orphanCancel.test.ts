import { describe, it, expect, vi, beforeEach } from 'vitest';
import { cancelOrphan, type OrphanCancelDeps } from './orphanCancel';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import type { WaybillIssuer } from '@/lib/logistics/issue/issuer';

interface MockDoc {
  state: string;
  recover_next_at: number | null;
  vendor_order_no?: string;
  issue_ref?: string;
  tracking_number?: string;
  orphan_attempts?: number;
  orphan_giveup_alert_sent_at?: number | null;
  carrier_code?: string;
}

function createStrictDb(initialDocs: Record<string, MockDoc>) {
  const store = new Map<string, any>(Object.entries(initialDocs));
  const makeRef = (p: string): any => ({
    path: p, id: p.split('/').pop() || '',
    get: async () => ({ id: p.split('/').pop() || '', exists: store.has(p), data: () => store.get(p) || {} }),
    collection: (sub: string) => ({ doc: (id: string) => makeRef(`${p}/${sub}/${id}`) }),
    update: async (updates: any) => store.set(p, { ...(store.get(p) || {}), ...updates }),
  });
  let txLock = Promise.resolve();
  return {
    store,
    collection: (col: string) => ({ doc: (id: string) => makeRef(`${col}/${id}`) }),
    doc: (p: string) => makeRef(p),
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

function makeIssuer(lookup = vi.fn(), cancel = vi.fn()): WaybillIssuer {
  return { id: 'mock', finalityMinutes: 0, checkContract: vi.fn(), issue: vi.fn(), lookup, cancel };
}

describe('orphanCancel unit tests', () => {
  const cc = 'CO01';
  const issueId = 'iss_orphan_1';
  const issuePath = `Companies/${cc}/WaybillIssues/${issueId}`;
  const nowMs = 1000000;
  const getDeadline = () => Date.now() + 10000;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. issue_ref 없음 -> lookup 1회 뒤 cancel 1회 -> applyCancelOutcome(CANCELED, CRON) 1회', async () => {
    const db = createStrictDb({
      [issuePath]: { state: 'ORPHAN', recover_next_at: nowMs - 1000, vendor_order_no: 'ORD_100', tracking_number: '12345678', carrier_code: 'CJ' },
    });
    const lookupMock = vi.fn().mockResolvedValue({ ok: true, issueRef: 'REF_FOUND', trackingNumber: '12345678' });
    const cancelMock = vi.fn().mockResolvedValue({ ok: true });
    const applyOutcomeMock = vi.fn().mockResolvedValue({ state: 'CANCELED', transitioned: true });

    const deps: OrphanCancelDeps = {
      issuer: makeIssuer(lookupMock, cancelMock),
      providerCtx: {} as any,
      applyCancelOutcome: applyOutcomeMock,
    };
    const res = await cancelOrphan(db, { cc, issueId, nowMs, deadlineMs: getDeadline() }, deps);

    expect(lookupMock).toHaveBeenCalledWith('ORD_100', expect.anything());
    expect(cancelMock).toHaveBeenCalledWith('REF_FOUND', expect.anything(), nowMs);
    expect(applyOutcomeMock).toHaveBeenCalledWith(
      db, expect.objectContaining({ uid: 'system:parcel-cron', company_code: cc }),
      { cc, issueId, outcome: 'CANCELED', nowMs, transitionActor: 'CRON' }
    );
    expect(res).toBe('CANCELED');
  });

  it('2. issue_ref 있음 -> lookup 0회', async () => {
    const db = createStrictDb({
      [issuePath]: { state: 'ORPHAN', recover_next_at: nowMs - 1000, issue_ref: 'REF_EXISTING', carrier_code: 'CJ' },
    });
    const lookupMock = vi.fn();
    const cancelMock = vi.fn().mockResolvedValue({ ok: true });
    const applyOutcomeMock = vi.fn().mockResolvedValue({ state: 'CANCELED', transitioned: true });

    const res = await cancelOrphan(db, { cc, issueId, nowMs, deadlineMs: getDeadline() }, {
      issuer: makeIssuer(lookupMock, cancelMock), providerCtx: {} as any, applyCancelOutcome: applyOutcomeMock,
    });
    expect(lookupMock).toHaveBeenCalledTimes(0);
    expect(cancelMock).toHaveBeenCalledWith('REF_EXISTING', expect.anything(), nowMs);
    expect(res).toBe('CANCELED');
  });

  it('3. lookup NOT_FOUND -> cancel 0회, CANCELED 처리', async () => {
    const db = createStrictDb({
      [issuePath]: { state: 'ORPHAN', recover_next_at: nowMs - 1000, vendor_order_no: 'ORD_NOT_FOUND', carrier_code: 'CJ' },
    });
    const lookupMock = vi.fn().mockResolvedValue({ ok: false, code: 'NOT_FOUND' });
    const cancelMock = vi.fn();
    const applyOutcomeMock = vi.fn().mockResolvedValue({ state: 'CANCELED', transitioned: true });

    const res = await cancelOrphan(db, { cc, issueId, nowMs, deadlineMs: getDeadline() }, {
      issuer: makeIssuer(lookupMock, cancelMock), providerCtx: {} as any, applyCancelOutcome: applyOutcomeMock,
    });
    expect(lookupMock).toHaveBeenCalledTimes(1);
    expect(cancelMock).toHaveBeenCalledTimes(0);
    expect(applyOutcomeMock).toHaveBeenCalledTimes(1);
    expect(res).toBe('CANCELED');
  });

  it('4. cancel 거절 4회째 -> RETRY, +1시간', async () => {
    const db = createStrictDb({
      [issuePath]: { state: 'ORPHAN', recover_next_at: nowMs - 1000, issue_ref: 'REF_REJECT', orphan_attempts: 3, carrier_code: 'CJ' },
    });
    const cancelMock = vi.fn().mockResolvedValue({ ok: false, code: 'ALREADY_PICKED_UP', message: '집하 완료' });

    const res = await cancelOrphan(db, { cc, issueId, nowMs, deadlineMs: getDeadline() }, {
      issuer: makeIssuer(vi.fn(), cancelMock), providerCtx: {} as any,
    });
    expect(res).toBe('RETRY');
    const doc = db.store.get(issuePath);
    expect(doc.orphan_attempts).toBe(4);
    expect(doc.recover_next_at).toBe(nowMs + 3600000);
  });

  it('5. 5회째 -> GIVE_UP, recover_next_at null, 알림 1회', async () => {
    const db = createStrictDb({
      [issuePath]: { state: 'ORPHAN', recover_next_at: nowMs - 1000, issue_ref: 'REF_FAIL5', orphan_attempts: 4, tracking_number: '12345678', carrier_code: 'CJ' },
    });
    const cancelMock = vi.fn().mockResolvedValue({ ok: false, code: 'TIMEOUT', message: 'timeout' });
    const notifyGiveUpMock = vi.fn().mockResolvedValue(undefined);

    const res = await cancelOrphan(db, { cc, issueId, nowMs, deadlineMs: getDeadline() }, {
      issuer: makeIssuer(vi.fn(), cancelMock), providerCtx: {} as any, notifyOrphanGiveUp: notifyGiveUpMock,
    });
    expect(res).toBe('GIVE_UP');
    const doc = db.store.get(issuePath);
    expect(doc.orphan_attempts).toBe(5);
    expect(doc.recover_next_at).toBeNull();
    expect(doc.orphan_giveup_alert_sent_at).toBe(nowMs);
    expect(notifyGiveUpMock).toHaveBeenCalledWith(cc, issueId, '12345678');
  });

  it('6. 6번째 호출 없음 (주차라 대상 아님)', async () => {
    const db = createStrictDb({
      [issuePath]: { state: 'ORPHAN', recover_next_at: null, orphan_attempts: 5, carrier_code: 'CJ' },
    });
    const cancelMock = vi.fn();
    const res = await cancelOrphan(db, { cc, issueId, nowMs, deadlineMs: getDeadline() }, {
      issuer: makeIssuer(vi.fn(), cancelMock), providerCtx: {} as any,
    });
    expect(res).toBe('SKIPPED');
    expect(cancelMock).toHaveBeenCalledTimes(0);
  });

  it('7. 이미 alert_sent_at 있으면 알림 0', async () => {
    const db = createStrictDb({
      [issuePath]: { state: 'ORPHAN', recover_next_at: nowMs - 500, issue_ref: 'REF_ALERT', orphan_attempts: 4, orphan_giveup_alert_sent_at: nowMs - 1000, carrier_code: 'CJ' },
    });
    const cancelMock = vi.fn().mockResolvedValue({ ok: false, code: 'TIMEOUT', message: 'timeout' });
    const notifyGiveUpMock = vi.fn();

    const res = await cancelOrphan(db, { cc, issueId, nowMs, deadlineMs: getDeadline() }, {
      issuer: makeIssuer(vi.fn(), cancelMock), providerCtx: {} as any, notifyOrphanGiveUp: notifyGiveUpMock,
    });
    expect(res).toBe('GIVE_UP');
    expect(notifyGiveUpMock).toHaveBeenCalledTimes(0);
  });

  it('8. 리스 경합(두 실행 동시) -> 업체 cancel 1회만', async () => {
    const db = createStrictDb({
      [issuePath]: { state: 'ORPHAN', recover_next_at: nowMs - 500, issue_ref: 'REF_RACE', carrier_code: 'CJ' },
    });
    const cancelMock = vi.fn().mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return { ok: true };
    });
    const applyOutcomeMock = vi.fn().mockResolvedValue({ state: 'CANCELED', transitioned: true });

    const deps = {
      issuer: makeIssuer(vi.fn(), cancelMock), providerCtx: {} as any, applyCancelOutcome: applyOutcomeMock,
    };
    const [res1, res2] = await Promise.all([
      cancelOrphan(db, { cc, issueId, nowMs, deadlineMs: getDeadline() }, deps),
      cancelOrphan(db, { cc, issueId, nowMs, deadlineMs: getDeadline() }, deps),
    ]);

    expect(cancelMock).toHaveBeenCalledTimes(1);
    expect([res1, res2]).toContain('CANCELED');
    expect([res1, res2]).toContain('SKIPPED');
  });
});
