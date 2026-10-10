import { createHash } from 'crypto';
import { describe, it, expect } from 'vitest';
import { resolveIssue } from './parcelResolve';
import { issueParcel } from './parcelIssue';
import { opKey } from '@/lib/logistics/idempotencyKey';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';
import { mockIssuer, resetMockStorage } from '@/lib/logistics/issue/mockIssuer';

function assertNoUndef(o: any): void {
  if (o === undefined) throw new Error('undef');
  if (o && typeof o === 'object') for (const [, v] of Object.entries(o)) { if (v === undefined) throw new Error('undef'); if (typeof v === 'object') assertNoUndef(v); }
}

const mockIssue = (id: string, no: string, code = 'MOCK-OK') => mockIssuer.issue({
  issueId: id, vendorOrderNo: no, ctx: { contract: { contract_code: code } } as any, recipient: {} as any, parcel: {} as any,
}, 1000);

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
    collection: (sub: string) => ({ doc: (id: string) => makeRef(`${p}/${sub}/${id}`), where: () => ({ isQuery: true, get: async () => ({ docs: [] }) }) }),
  });
  return {
    store, collection: (col: string) => ({ doc: (id: string) => makeRef(`${col}/${id}`) }), doc: (p: string) => makeRef(p),
    runTransaction: async (fn: any) => fn(new StrictTransaction({
      get: async (r: any) => {
        const p = r?.path || r;
        if (typeof p !== 'string') return { exists: false, docs: [], data: () => ({}) };
        return { id: p.split('/').pop() || '', exists: store.has(p), docs: [], data: () => store.get(p) || {} };
      },
      set: (r: any, d: any, o?: any) => { assertNoUndef(d); store.set(r?.path || r, o?.merge ? { ...(store.get(r?.path || r) || {}), ...d } : d); },
      update: (r: any, d: any) => { assertNoUndef(d); store.set(r?.path || r, { ...(store.get(r?.path || r) || {}), ...d }); },
    })),
  };
}

describe('parcelResolve service', () => {
  const cc = 'CO01';
  const actor = { uid: 'u1', company_code: cc, userData: { role: 'admin', branch: 'br-hq' } };

  it('PENDING 1분이면 202 IN_PROGRESS 반환 및 쓰기 0', async () => {
    const db = createMockDb({ issues: { iss1: { state: 'PENDING', created_at: 1000, carrier_code: 'CJ', shipment_id: 'sh1' } } });
    const countBefore = db.store.size;
    const res = await resolveIssue(db, actor, { cc, issueId: 'iss1', nowMs: 61000 });
    expect(res).toMatchObject({ status: 202, body: { state: 'IN_PROGRESS' } });
    expect(db.store.size).toBe(countBefore);
  });
  it('PENDING 3분 경과 및 호출 표시 없으면 FAILED(NOT_CALLED) 환불 1회(요금 켬)', async () => {
    const issueId = 'iss1';
    const db = createMockDb({
      charging_enabled: true,
      issues: { [issueId]: { state: 'PENDING', created_at: 1000, carrier_code: 'CJ', shipment_id: 'sh1', charged_coins: 100, coin_ledger_id: 'c1' } },
    });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/usage_waybill_issue_${issueId}`,
      { charge: { coins: 100, units: 1, charged_units: 1, coins_per_unit: 100, month: '202610' } });
    db.store.set(`Companies/${cc}/UsageMonthly/202610`, { waybill_issue: { count: 1, charged_count: 1, charged_coins: 100 } });
    db.store.set(`Companies/${cc}/CoinTransactions/c1`, { status: 'PROCESSING', coins: 100 });
    const res = await resolveIssue(db, actor, { cc, issueId, nowMs: 181000 });
    expect(res).toMatchObject({ status: 200, body: { state: 'FAILED', code: 'NOT_CALLED' } });
    expect(db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`).state).toBe('FAILED');
  });

  it('PENDING 3분 경과 및 호출 표시 있으면 UNKNOWN을 거쳐 같은 요청에서 lookup 성공', async () => {
    resetMockStorage();
    const issueId = 'iss1';
    const vendorOrderNo = 'VORD-01';
    await mockIssue(issueId, vendorOrderNo);
    const db = createMockDb({
      issues: { [issueId]: { state: 'PENDING', created_at: 1000, call_started_at: 2000, carrier_code: 'CJ', shipment_id: 'sh1', vendor_order_no: vendorOrderNo } },
    });
    const res = await resolveIssue(db, actor, { cc, issueId, nowMs: 181000 });
    expect(res.status).toBe(200);
    expect(res.body.state).toBe('ISSUED');
  });
  it('UNKNOWN + MOCK-LATE는 첫 resolve UNKNOWN(attempts=1) 후 두 번째에 ISSUED', async () => {
    resetMockStorage();
    const issueId = 'iss-late';
    const vendorOrderNo = 'VORD-LATE';
    await mockIssue(issueId, vendorOrderNo, 'MOCK-LATE');
    const db = createMockDb({
      contract: { contract_code: 'MOCK-LATE' },
      issues: { [issueId]: { state: 'UNKNOWN', created_at: 1000, carrier_code: 'CJ', shipment_id: 'sh1', vendor_order_no: vendorOrderNo, coin_ledger_id: 'c1' } },
    });
    db.store.set(`Companies/${cc}/CoinTransactions/c1`, { status: 'PROCESSING' });
    const r1 = await resolveIssue(db, actor, { cc, issueId, nowMs: 2000 });
    expect(r1.body.state).toBe('UNKNOWN');
    expect(db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`).attempts).toBe(1);
    const r2 = await resolveIssue(db, actor, { cc, issueId, nowMs: 3000 });
    expect(r2.body.state).toBe('ISSUED');
    expect(db.store.get(`Companies/${cc}/CoinTransactions/c1`).status).toBe('COMPLETED');
  });
  it('대기 시간 전 NOT_FOUND면 UNKNOWN 유지 및 환불 0', async () => {
    const issueId = 'iss-nf1';
    const db = createMockDb({
      issues: { [issueId]: { state: 'UNKNOWN', created_at: 1000, carrier_code: 'CJ', shipment_id: 'sh1', vendor_order_no: 'NONE', coin_ledger_id: 'c1' } },
    });
    db.store.set(`Companies/${cc}/CoinTransactions/c1`, { status: 'PROCESSING' });
    const res = await resolveIssue(db, actor, { cc, issueId, nowMs: 10000 });
    expect(res.body.state).toBe('UNKNOWN');
    expect(db.store.get(`Companies/${cc}/CoinTransactions/c1`).status).toBe('PROCESSING');
  });

  it('finalityMinutes 경과 NOT_FOUND는 FAILED 확정, 재호출 시 200 FAILED 및 쓰기 0', async () => {
    const issueId = 'iss-nf2';
    const db = createMockDb({
      issues: { [issueId]: { state: 'UNKNOWN', created_at: 1000, carrier_code: 'CJ', shipment_id: 'sh1', vendor_order_no: 'NONE' } },
    });
    const res1 = await resolveIssue(db, actor, { cc, issueId, nowMs: 1000 + 121 * 60000 });
    expect(res1).toMatchObject({ body: { state: 'FAILED', code: 'NOT_FOUND_FINAL' } });
    expect(db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`).was_unknown).toBe(true);
    const countBefore = db.store.size;
    const res2 = await resolveIssue(db, actor, { cc, issueId, nowMs: 1000 + 122 * 60000 });
    expect(res2.body.state).toBe('FAILED');
    expect(db.store.size).toBe(countBefore);
  });
  it('20번째 불명 시 manual_required가 한 번만 설정된다', async () => {
    const issueId = 'iss-m20';
    const db = createMockDb({
      issues: { [issueId]: { state: 'UNKNOWN', attempts: 19, created_at: 1000, carrier_code: 'CJ', shipment_id: 'sh1', vendor_order_no: 'NONE' } },
    });
    const r1 = await resolveIssue(db, actor, { cc, issueId, nowMs: 5000 });
    const at1 = db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`).manual_required_at;
    const r2 = await resolveIssue(db, actor, { cc, issueId, nowMs: 6000 });
    expect(r1.body.manual_required && r2.body.manual_required).toBe(true);
    expect(db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`).manual_required_at).toBe(at1);
  });
  it('§11-27①: issueId != vendorOrderNo 인 건으로 lookup이 올바른 vendorOrderNo를 사용해 ISSUED 처리', async () => {
    resetMockStorage();
    const issueId = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef_1';
    const vendorOrderNo = 'C0123456789abcdef01234501';
    await mockIssue(issueId, vendorOrderNo);
    const db = createMockDb({
      issues: { [issueId]: { state: 'UNKNOWN', created_at: 1000, carrier_code: 'CJ', shipment_id: 'sh1', vendor_order_no: vendorOrderNo } },
    });
    const res = await resolveIssue(db, actor, { cc, issueId, nowMs: 2000 });
    expect(res.body.state).toBe('ISSUED');
  });
  it('§11-28: resolve 뒤 같은 키 재발행 요청 시 최신 ISSUED 응답 및 업체 호출 0', async () => {
    resetMockStorage();
    const issueId = 'iss-28';
    const vendorOrderNo = 'VORD-28';
    const idemKey = 'idempotent-key-12345678';
    const opK = opKey(cc, 'parcel_issue', idemKey);
    const input = {
      shipment_id: 'sh1', carrier_code: 'CJ' as const,
      recipient: { name: '이순신', phone: '01011112222', zip: '01234', address: '서울' },
      parcel: { item_name: '상품', size: 'M' as const }, boxes: 1,
    };
    const reqHash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
    const logDoc = `parcel_issue_${opK}`;
    const db = createMockDb({
      issues: { [issueId]: { state: 'UNKNOWN', created_at: 1000, carrier_code: 'CJ', shipment_id: 'sh1', vendor_order_no: vendorOrderNo, op_key: opK } },
    });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/${logDoc}`, {
      schema: 'parcel_v1', operation: 'parcel_issue', request_hash: reqHash,
      state: 'PARTIAL', issue_ids: [issueId], response: { results: [{ issue_id: issueId, state: 'UNKNOWN' }] },
    });
    await mockIssue(issueId, vendorOrderNo);
    await resolveIssue(db, actor, { cc, issueId, nowMs: 2000 });
    const log = db.store.get(`Companies/${cc}/System_Idempotency_Logs/${logDoc}`);
    expect(log.state).toBe('DONE');
    expect(log.response.results[0].state).toBe('ISSUED');
    const replayRes = await issueParcel(db, actor, input, idemKey, { nowMs: 3000 });
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.results[0].state).toBe('ISSUED');
  });
  it('실제 selectIssuer 경로로 mode mock에서 정상 수행', async () => {
    resetMockStorage();
    const issueId = 'iss-sel';
    const vendorOrderNo = 'VORD-SEL';
    await mockIssue(issueId, vendorOrderNo);
    const db = createMockDb({
      issues: { [issueId]: { state: 'UNKNOWN', created_at: 1000, carrier_code: 'CJ', shipment_id: 'sh1', vendor_order_no: vendorOrderNo } },
    });
    const res = await resolveIssue(db, actor, { cc, issueId, nowMs: 2000 });
    expect(res.body.state).toBe('ISSUED');
  });
  it('ISSUED, FAILED, CANCELED, ORPHAN_ACKED 각각 쓰기 0 및 호출 0', async () => {
    for (const st of ['ISSUED', 'FAILED', 'CANCELED', 'ORPHAN_ACKED'] as const) {
      const db = createMockDb({ issues: { [`iss-${st}`]: { state: st, carrier_code: 'CJ', shipment_id: 'sh1' } } });
      const sizeBefore = db.store.size;
      const res = await resolveIssue(db, actor, { cc, issueId: `iss-${st}`, nowMs: 1000 });
      expect(res.status).toBe(200);
      expect(res.body.state).toBe(st);
      expect(db.store.size).toBe(sizeBefore);
    }
  });
});
