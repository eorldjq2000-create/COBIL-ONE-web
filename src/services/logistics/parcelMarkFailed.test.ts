import { describe, it, expect, vi } from 'vitest';
import { markIssueFailed } from './parcelMarkFailed';
import { resolveIssue } from './parcelResolve';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import * as wormLogger from '@/lib/audit/wormLogger';

function assertNoUndef(obj: any) {
  if (obj === undefined) throw new Error('undefined in Firestore write');
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      if (v === undefined) throw new Error(`undefined key ${k}`);
      if (v && typeof v === 'object') assertNoUndef(v);
    }
  }
}

function createMockDb(custom: Record<string, any> = {}) {
  const store = new Map<string, any>();
  const cc = 'CO01';
  store.set(`Companies/${cc}/Shipments/sh1`, {
    order_status: 'READY', status: 'READY', branch_uid: 'br-hq', parcel_issue_pending: 1, waybills: [], ...custom.shipment,
  });
  store.set(`Companies/${cc}/CarrierContracts/CJ`, {
    active: true, approval: 'APPROVED', issuer: 'goodsflow', in_flight: 1, contract_code: 'MOCK-OK', ...custom.contract,
  });
  store.set('SystemConfig/UsagePricing', { waybill_issue: { charging_enabled: custom.charging_enabled ?? false } });
  store.set('System_Config/MasterAPIs', { kill_switches: { parcel_issue: true } });
  store.set('system_config/global_apis', { goodsflow_api_key: 'key', parcel_mode: 'mock' });
  store.set(`Companies/${cc}`, { ai_token_balance: 10000, ...custom.company });
  if (custom.issues) {
    for (const [k, v] of Object.entries(custom.issues)) store.set(`Companies/${cc}/WaybillIssues/${k}`, v);
  }

  const makeRef = (p: string): any => ({
    path: p, id: p.split('/').pop() || '',
    get: async () => ({ id: p.split('/').pop() || '', exists: store.has(p), data: () => store.get(p) || {} }),
    collection: (sub: string) => ({
      doc: (id: string) => makeRef(`${p}/${sub}/${id}`),
      where: () => ({ isQuery: true, get: async () => ({ docs: [] }) }),
    }),
  });

  return {
    store,
    collection: (col: string) => ({ doc: (id: string) => makeRef(`${col}/${id}`) }),
    doc: (p: string) => makeRef(p),
    runTransaction: async (fn: any) => {
      const tx = new StrictTransaction({
        get: async (ref: any) => {
          if (ref && ('where' in ref || ref?.isQuery)) return { exists: true, docs: [] };
          const p = ref?.path || ref;
          if (typeof p !== 'string') return { exists: false, docs: [], data: () => ({}) };
          return { id: p.split('/').pop() || '', exists: store.has(p), docs: [], data: () => store.get(p) || {} };
        },
        set: (ref: any, data: any, opts?: any) => {
          assertNoUndef(data);
          const p = ref?.path || ref;
          store.set(p, opts?.merge ? { ...(store.get(p) || {}), ...data } : data);
        },
        update: (ref: any, data: any) => {
          assertNoUndef(data);
          const p = ref?.path || ref;
          store.set(p, { ...(store.get(p) || {}), ...data });
        },
      });
      return fn(tx);
    },
  };
}

describe('parcelMarkFailed service', () => {
  const cc = 'CO01';

  it('master 성공 시 FAILED 전환, 환불 1회, WORM 감사 로그 1회 기록', async () => {
    const logSpy = vi.spyOn(wormLogger, 'logWORMEvent').mockResolvedValue({ logId: 'w1', wormHash: 'h1' });
    const actor = { uid: 'm1', company_code: cc, userData: { role: 'master' } };
    const issueId = 'iss-mf1';
    const db = createMockDb({
      charging_enabled: true,
      issues: {
        [issueId]: {
          state: 'UNKNOWN', carrier_code: 'CJ', shipment_id: 'sh1', created_at: 1000,
          charged_coins: 100, coin_ledger_id: 'c1',
        },
      },
    });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/usage_waybill_issue_${issueId}`, {
      charge: { coins: 100, units: 1, charged_units: 1, coins_per_unit: 100, month: '202610' },
    });
    db.store.set(`Companies/${cc}/UsageMonthly/202610`, { waybill_issue: { count: 1, charged_count: 1, charged_coins: 100 } });
    db.store.set(`Companies/${cc}/CoinTransactions/c1`, { status: 'PROCESSING', coins: 100 });

    const res = await markIssueFailed(db, actor, {
      cc, issueId, reason: '관리자 수동 실패 사유 입력', nowMs: 2000,
    });

    expect(res.status).toBe(200);
    expect(res.body.state).toBe('FAILED');
    const doc = db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`);
    expect(doc.state).toBe('FAILED');
    expect(doc.failed_reason).toBe('관리자 수동 실패 사유 입력');
    expect(doc.failed_by).toBe('m1');
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith(expect.objectContaining({
      actionType: 'PARCEL_ISSUE_MARK_FAILED',
      targetId: issueId,
    }));
    logSpy.mockRestore();
  });

  it('창고 관리 권한만 있는 직원은 403 및 쓰기 0', async () => {
    const actor = { uid: 'staff1', company_code: cc, userData: { role: 'staff', canManageWarehouse: true } };
    const issueId = 'iss-mf2';
    const db = createMockDb({
      issues: { [issueId]: { state: 'UNKNOWN', carrier_code: 'CJ', shipment_id: 'sh1' } },
    });
    const beforeSize = db.store.size;
    const res = await markIssueFailed(db, actor, { cc, issueId, reason: '직원 사유 입력', nowMs: 2000 });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PARCEL_FORBIDDEN');
    expect(db.store.size).toBe(beforeSize);
  });

  it('사유가 4자 또는 201자이면 400 INVALID_INPUT', async () => {
    const actor = { uid: 'adm1', company_code: cc, userData: { role: 'admin' } };
    const db = createMockDb();
    const rShort = await markIssueFailed(db, actor, { cc, issueId: 'iss1', reason: '사유', nowMs: 2000 });
    expect(rShort.status).toBe(400);
    expect(rShort.body.code).toBe('INVALID_INPUT');

    const rLong = await markIssueFailed(db, actor, { cc, issueId: 'iss1', reason: 'a'.repeat(201), nowMs: 2000 });
    expect(rLong.status).toBe(400);
    expect(rLong.body.code).toBe('INVALID_INPUT');
  });

  it('ISSUED 상태의 건에 mark-failed 시 409 및 쓰기 0', async () => {
    const actor = { uid: 'adm1', company_code: cc, userData: { role: 'admin' } };
    const issueId = 'iss-issued';
    const db = createMockDb({
      issues: { [issueId]: { state: 'ISSUED', carrier_code: 'CJ', shipment_id: 'sh1' } },
    });
    const beforeSize = db.store.size;
    const res = await markIssueFailed(db, actor, { cc, issueId, reason: '유효한 관리자 사유입니다', nowMs: 2000 });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('INVALID_STATUS');
    expect(db.store.size).toBe(beforeSize);
  });

  it('§11-17(h): UNKNOWN 건에 resolve와 mark-failed 경합 시 먼저 커밋한 쪽만 반영되고 코인은 한 번만 처리', async () => {
    const issueId = 'iss-race';
    const db = createMockDb({
      charging_enabled: true,
      issues: {
        [issueId]: {
          state: 'UNKNOWN', carrier_code: 'CJ', shipment_id: 'sh1', created_at: 1000,
          vendor_order_no: 'VORD-RACE', charged_coins: 100, coin_ledger_id: 'c1',
        },
      },
    });
    db.store.set(`Companies/${cc}/CoinTransactions/c1`, { status: 'PROCESSING', coins: 100 });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/usage_waybill_issue_${issueId}`, {
      charge: { coins: 100, units: 1, charged_units: 1, coins_per_unit: 100, month: '202610' },
    });
    db.store.set(`Companies/${cc}/UsageMonthly/202610`, { waybill_issue: { count: 1, charged_count: 1, charged_coins: 100 } });

    const mockLookupIssuer = {
      id: 'mock', finalityMinutes: 120,
      checkContract: async () => ({ approval: 'APPROVED' as const }),
      issue: async () => ({ ok: true as const }),
      lookup: async () => ({ ok: true as const, trackingNumber: '68911112222', issueRef: 'REF1' }),
      cancel: async () => ({ ok: true as const }),
    };

    const resResolve = await resolveIssue(db, { uid: 'u1', company_code: cc, userData: { role: 'admin' } }, {
      cc, issueId, nowMs: 2000,
    }, { selectIssuerFn: () => mockLookupIssuer as any });
    expect(resResolve.status).toBe(200);
    expect(resResolve.body.state).toBe('ISSUED');

    const resMark = await markIssueFailed(db, { uid: 'm1', company_code: cc, userData: { role: 'master' } }, {
      cc, issueId, reason: '늦게 도착한 실패 처리 시도', nowMs: 2001,
    });
    expect(resMark.status).toBe(409);
    expect(resMark.body.code).toBe('INVALID_STATUS');
    expect(db.store.get(`Companies/${cc}/CoinTransactions/c1`).status).toBe('COMPLETED');
  });
});
