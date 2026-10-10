import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { resolveIssue } from './parcelResolve';
import { markIssueFailed } from './parcelMarkFailed';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { writeRefundUsage } from '@/services/usage/meteredUsage';
import { POST as resolveRoute } from '@/app/api/logistics/parcel/issues/[issueId]/resolve/route';
import { POST as markFailedRoute } from '@/app/api/logistics/parcel/issues/[issueId]/mark-failed/route';
import { POST as ackOrphanRoute } from '@/app/api/logistics/parcel/issues/[issueId]/ack-orphan/route';

const routeMocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), dbThrow: false,
  sensitiveMsg: 'CRITICAL_DATABASE_FAIL: serviceKey=SK_SECRET_9999 at stack Trace in /secret/path',
}));

vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: vi.fn() }));
vi.mock('@/services/usage/meteredUsage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/usage/meteredUsage')>();
  return { ...actual, writeRefundUsage: vi.fn((...args: any[]) => (actual as any).writeRefundUsage(...args)) };
});
vi.mock('@/lib/api-auth', () => ({ verifyUser: routeMocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({
  db: {
    collection: () => {
      if (routeMocks.dbThrow) throw new Error(routeMocks.sensitiveMsg);
      return { doc: () => ({ collection: () => ({ doc: () => ({ get: async () => ({ exists: false }) }) }) }) };
    },
  },
}));

function assertNoUndef(o: any): void {
  if (o === undefined) throw new Error('undef');
  if (o && typeof o === 'object') for (const [, v] of Object.entries(o)) { if (v === undefined) throw new Error('undef'); if (typeof v === 'object') assertNoUndef(v); }
}

const mkIssuer = (ret: any) => () => ({ finalityMinutes: 120, lookup: async () => ret });

function createMockDb(custom: Record<string, any> = {}) {
  const store = new Map<string, any>([
    ['Companies/CO01/Shipments/sh1', { order_status: 'READY', status: 'READY', branch_uid: 'br-hq', parcel_issue_pending: 1, waybills: [], ...custom.shipment }],
    ['Companies/CO01/CarrierContracts/CJ', { active: true, approval: 'APPROVED', issuer: 'goodsflow', in_flight: 1, contract_code: 'MOCK-OK', ...custom.contract }],
    ['SystemConfig/UsagePricing', { waybill_issue: { charging_enabled: custom.charging_enabled ?? false } }],
    ['System_Config/MasterAPIs', { kill_switches: { parcel_issue: true } }],
    ['system_config/global_apis', { goodsflow_api_key: 'key', parcel_mode: 'mock' }],
    ['Companies/CO01', { ai_token_balance: 10000, ...custom.company }],
  ]);
  if (custom.issues) for (const [k, v] of Object.entries(custom.issues)) store.set(`Companies/CO01/WaybillIssues/${k}`, v);
  const makeRef = (p: string): any => ({
    path: p, id: p.split('/').pop() || '',
    get: async () => ({ id: p.split('/').pop() || '', exists: store.has(p), data: () => store.get(p) || {} }),
    collection: (sub: string) => ({
      doc: (id: string) => makeRef(`${p}/${sub}/${id}`),
      where: () => ({ isQuery: true, get: async () => ({ docs: custom.dupDocs || [] }) }),
    }),
  });
  return {
    store, collection: (col: string) => ({ doc: (id: string) => makeRef(`${col}/${id}`) }), doc: (p: string) => makeRef(p),
    runTransaction: async (fn: any) => fn(new StrictTransaction({
      get: async (r: any) => {
        if (r && ('where' in r || r?.isQuery)) return { exists: true, docs: custom.dupDocs || [] };
        const p = r?.path || r;
        if (typeof p !== 'string') return { exists: false, docs: [], data: () => ({}) };
        return { id: p.split('/').pop() || '', exists: store.has(p), docs: [], data: () => store.get(p) || {} };
      },
      set: (r: any, d: any, o?: any) => { assertNoUndef(d); store.set(r?.path || r, o?.merge ? { ...(store.get(r?.path || r) || {}), ...d } : d); },
      update: (r: any, d: any) => { assertNoUndef(d); store.set(r?.path || r, { ...(store.get(r?.path || r) || {}), ...d }); },
    })),
  };
}

describe('parcelResolve.review2 race and leakage tests', () => {
  const cc = 'CO01';
  const actor = { uid: 'u1', company_code: cc, userData: { role: 'admin', branch: 'br-hq' } };

  it('① PENDING·호출 표시·3분: resolve 직전 ISSUED 커밋 -> 응답 ISSUED, lookup 0', async () => {
    let lookupCount = 0;
    const issueId = 'iss-race-1';
    const db = createMockDb({ issues: { [issueId]: { state: 'PENDING', created_at: 1000, call_started_at: 2000, carrier_code: 'CJ', shipment_id: 'sh1' } } });
    const origRunTx = db.runTransaction;
    db.runTransaction = async (fn: any) => {
      db.store.set(`Companies/${cc}/WaybillIssues/${issueId}`, { state: 'ISSUED', tracking_number: 'TRK-ORIG', carrier_code: 'CJ', shipment_id: 'sh1' });
      return origRunTx(fn);
    };
    const sel = () => ({ finalityMinutes: 120, lookup: async () => { lookupCount++; return { ok: true, trackingNumber: '68911112222' }; } });
    const res = await resolveIssue(db, actor, { cc, issueId, nowMs: 181000 }, { selectIssuerFn: sel as any });
    expect(res).toMatchObject({ status: 200, body: { state: 'ISSUED', tracking_number: 'TRK-ORIG' } });
    expect(lookupCount).toBe(0);
  });

  it('② attempts CAS 직전 상태 FAILED로 바뀜 -> 응답 FAILED, 쓰기 0', async () => {
    const issueId = 'iss-cas-fail';
    const db = createMockDb({ issues: { [issueId]: { state: 'UNKNOWN', created_at: 1000, carrier_code: 'CJ', shipment_id: 'sh1', attempts: 5 } } });
    let txWrites = 0;
    const origRunTx = db.runTransaction;
    db.runTransaction = async (fn: any) => {
      db.store.set(`Companies/${cc}/WaybillIssues/${issueId}`, { state: 'FAILED', error_code: 'MARKED_FAILED', carrier_code: 'CJ', shipment_id: 'sh1' });
      return origRunTx((tx: any) => {
        const origSet = tx.set.bind(tx);
        tx.set = (...args: any[]) => { txWrites++; return origSet(...args); };
        return fn(tx);
      });
    };
    const res = await resolveIssue(db, actor, { cc, issueId, nowMs: 5000 }, { selectIssuerFn: mkIssuer({ ok: false, code: 'NOT_FOUND', message: '미등록' }) as any });
    expect(res).toMatchObject({ status: 200, body: { state: 'FAILED', code: 'MARKED_FAILED' } });
    expect(txWrites).toBe(0);
  });

  it('③ 중복 번호 UNKNOWN 19회 -> 20번째에 manual_required 한 번만', async () => {
    const issueId = 'iss-dup-20';
    const db = createMockDb({
      dupDocs: [{ id: 'sh-other', data: () => ({}) }],
      issues: { [issueId]: { state: 'UNKNOWN', attempts: 19, created_at: 1000, carrier_code: 'CJ', shipment_id: 'sh1' } },
    });
    const sel = mkIssuer({ ok: true, trackingNumber: '68900000000' });
    const r1 = await resolveIssue(db, actor, { cc, issueId, nowMs: 5000 }, { selectIssuerFn: sel as any });
    expect(r1.body).toMatchObject({ state: 'UNKNOWN', manual_required: true, code: 'DUPLICATE_TRACKING' });
    expect(db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`)).toMatchObject({ attempts: 20, manual_required: true, manual_required_at: 5000 });
    const r2 = await resolveIssue(db, actor, { cc, issueId, nowMs: 6000 }, { selectIssuerFn: sel as any });
    expect(r2.body).toMatchObject({ state: 'UNKNOWN', manual_required: true });
    expect(db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`)).toMatchObject({ attempts: 21, manual_required_at: 5000 });
  });

  it('④ mark-failed 겹침: 사이에 resolve가 FAILED 커밋 -> 200 FAILED, 감사 0회', async () => {
    vi.mocked(logWORMEvent).mockClear();
    const issueId = 'iss-mf-race';
    const db = createMockDb({ issues: { [issueId]: { state: 'UNKNOWN', carrier_code: 'CJ', shipment_id: 'sh1' } } });
    const origRunTx = db.runTransaction;
    db.runTransaction = async (fn: any) => {
      db.store.set(`Companies/${cc}/WaybillIssues/${issueId}`, { state: 'FAILED', error_code: 'NOT_FOUND_FINAL', carrier_code: 'CJ', shipment_id: 'sh1' });
      return origRunTx(fn);
    };
    const res = await markIssueFailed(db, actor, { cc, issueId, reason: '관리자 수동 취소 사유', nowMs: 5000 });
    expect(res).toMatchObject({ status: 200, body: { state: 'FAILED' } });
    expect(logWORMEvent).toHaveBeenCalledTimes(0);
  });

  it('⑤ 정상 mark-failed: 감사 1회', async () => {
    vi.mocked(logWORMEvent).mockClear();
    const issueId = 'iss-mf-ok';
    const db = createMockDb({ issues: { [issueId]: { state: 'UNKNOWN', carrier_code: 'CJ', shipment_id: 'sh1' } } });
    const res = await markIssueFailed(db, actor, { cc, issueId, reason: '관리자 수동 취소 사유', nowMs: 5000 });
    expect(res).toMatchObject({ status: 200, body: { state: 'FAILED', code: 'MARKED_FAILED' } });
    expect(logWORMEvent).toHaveBeenCalledTimes(1);
  });

  it('⑥ 세 라우트 500 에서 응답 본문에 Error 메시지·stack·serviceKey 0', async () => {
    routeMocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: cc, branch: 'br-hq', role: 'admin' } });
    routeMocks.dbThrow = true;
    const issueId = 'a'.repeat(64) + '_1';
    const req = (p: string, b: any) => new NextRequest(`http://localhost${p}`, { method: 'POST', body: JSON.stringify(b), headers: { 'content-type': 'application/json' } });
    const routes = [
      resolveRoute(req(`/api/logistics/parcel/issues/${issueId}/resolve`, {}), { params: Promise.resolve({ issueId }) }),
      markFailedRoute(req(`/api/logistics/parcel/issues/${issueId}/mark-failed`, { reason: '취소 사유 12345' }), { params: Promise.resolve({ issueId }) }),
      ackOrphanRoute(req(`/api/logistics/parcel/issues/${issueId}/ack-orphan`, { reason: '종결 사유 12345' }), { params: Promise.resolve({ issueId }) }),
    ];
    for (const r of await Promise.all(routes)) {
      expect(r.status).toBe(500);
      const str = JSON.stringify(await r.json());
      expect(str).not.toContain('CRITICAL_DATABASE_FAIL');
      expect(str).not.toContain('SK_SECRET_9999');
      expect(str).not.toContain('serviceKey');
      expect(str).not.toContain('stack');
      expect(str).toContain('INTERNAL_SERVER_ERROR');
    }
    routeMocks.dbThrow = false;
  });

  it('⑦ 환불 횟수 단언(환불 쓰기 횟수) 및 이미 확정 시 쓰기 0 단언', async () => {
    vi.mocked(writeRefundUsage).mockClear();
    const issueId = 'iss-refund-test';
    const db = createMockDb({
      charging_enabled: true,
      issues: { [issueId]: { state: 'UNKNOWN', created_at: 1000, carrier_code: 'CJ', shipment_id: 'sh1', charged_coins: 100, coin_ledger_id: 'c1' } },
    });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/usage_waybill_issue_${issueId}`, { charge: { coins: 100, units: 1, charged_units: 1, coins_per_unit: 100, month: '202610' } });
    db.store.set(`Companies/${cc}/UsageMonthly/202610`, { waybill_issue: { count: 1, charged_count: 1, charged_coins: 100 } });
    db.store.set(`Companies/${cc}/CoinTransactions/c1`, { status: 'PROCESSING', coins: 100 });
    const res1 = await resolveIssue(db, actor, { cc, issueId, nowMs: 1000 + 121 * 60000 }, { selectIssuerFn: mkIssuer({ ok: false, code: 'NOT_FOUND', message: '미발행' }) as any });
    expect(res1.body.state).toBe('FAILED');
    expect(writeRefundUsage).toHaveBeenCalledTimes(1);
    let secondTxWrites = 0;
    const origRunTx = db.runTransaction;
    db.runTransaction = async (fn: any) => origRunTx((tx: any) => {
      const origSet = tx.set.bind(tx);
      const origUpdate = tx.update.bind(tx);
      tx.set = (...args: any[]) => { secondTxWrites++; return origSet(...args); };
      tx.update = (...args: any[]) => { secondTxWrites++; return origUpdate(...args); };
      return fn(tx);
    });
    const res2 = await resolveIssue(db, actor, { cc, issueId, nowMs: 1000 + 122 * 60000 });
    expect(res2.body.state).toBe('FAILED');
    expect(secondTxWrites).toBe(0);
    expect(writeRefundUsage).toHaveBeenCalledTimes(1);
  });
});
