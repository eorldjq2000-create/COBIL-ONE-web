import { describe, it, expect, vi, afterEach } from 'vitest';
import { createHash } from 'crypto';
import { issueParcel } from './parcelIssue';
import { finalizeBox } from './parcelIssueFinalize';
import { createStrictMockDb } from './testing/parcelStrictDb';
import { opKey } from '@/lib/logistics/idempotencyKey';
import * as parcelRateLimit from '@/lib/logistics/parcelRateLimit';
import * as meteredUsage from '@/services/usage/meteredUsage';
import * as providerContextModule from '@/lib/logistics/issue/providerContext.server';
import type { IssueInput } from '@/lib/logistics/parcel/issueInput';

describe('parcelIssue review3 tests (Attempt 3: A, B-1~5, C)', () => {
  const cc = 'COMP01';
  const actor = { uid: 'user-1', company_code: cc, userData: { role: 'admin', branch: 'br-hq' } };
  const hashOf = (obj: any) => createHash('sha256').update(JSON.stringify(obj)).digest('hex');
  const makeInput = (boxes = 2): IssueInput => ({
    shipment_id: 'ship-1', carrier_code: 'CJ', boxes,
    recipient: { name: '홍길동', phone: '01012345678', zip: '06234', address: '서울 강남구' },
    parcel: { item_name: '상품', size: 'M' },
  });
  const mockIssuer = (opts: { onIssue?: () => Promise<void> | void; getTracking?: () => string } = {}) => ({
    id: 'mock', finalityMinutes: 120, checkContract: async () => ({ approval: 'APPROVED' as const }),
    issue: async () => {
      if (opts.onIssue) await opts.onIssue();
      return { ok: true as const, trackingNumber: opts.getTracking ? opts.getTracking() : '68912345678' };
    },
    lookup: async () => ({ ok: false as const, code: 'NOT_FOUND' as const }), cancel: async () => ({ ok: true as const }),
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it('A: 첫 요청 호출 중 같은 키 재요청 202 -> 완료 후 ISSUED·카운터 0 복귀', async () => {
    const db = createStrictMockDb();
    let resolveIssue!: () => void;
    const issuePromise = new Promise<void>((r) => { resolveIssue = r; });
    let calls = 0;
    const issuer = mockIssuer({ onIssue: async () => { calls++; await issuePromise; } });
    const req1 = issueParcel(db, actor, makeInput(1), 'a-hold-key-12345678', { nowMs: 1000, selectIssuerFn: () => issuer as any });
    await new Promise((r) => setTimeout(r, 25));
    const req2 = await issueParcel(db, actor, makeInput(1), 'a-hold-key-12345678', { nowMs: 2000, selectIssuerFn: () => issuer as any });
    expect(req2.status).toBe(202);
    expect(req2.body).toEqual({ state: 'IN_PROGRESS' });
    expect(calls).toBe(1);
    resolveIssue();
    const res1 = await req1;
    expect(res1.status).toBe(200);
    expect(res1.body.results[0].state).toBe('ISSUED');
    expect(calls).toBe(1);
    expect(db.store.get(`Companies/${cc}/Shipments/ship-1`).parcel_issue_pending).toBe(0);
    expect(db.store.get(`Companies/${cc}/CarrierContracts/CJ`).in_flight).toBe(0);
  });

  it('A: PARTIAL(박스 1 ISSUED, 박스 2 PENDING) 2분 안 재요청은 202', async () => {
    const db = createStrictMockDb({ shipment: { parcel_issue_pending: 1 } });
    const opK = opKey(cc, 'parcel_issue', 'partial-key-1234567');
    db.store.set(`Companies/${cc}/WaybillIssues/${opK}_1`, { state: 'ISSUED', tracking_number: '68911111111' });
    db.store.set(`Companies/${cc}/WaybillIssues/${opK}_2`, { state: 'PENDING' });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_${opK}`, {
      operation: 'parcel_issue', schema: 'parcel_v1', state: 'PARTIAL', created_at: 1000,
      issue_ids: [`${opK}_1`, `${opK}_2`], request_hash: hashOf(makeInput(2)),
    });
    const res = await issueParcel(db, actor, makeInput(2), 'partial-key-1234567', { nowMs: 30000 });
    expect(res.status).toBe(202); expect(res.body).toEqual({ state: 'IN_PROGRESS' });
  });

  it.each([
    ['budget', { nowMsSpy: true }],
    ['limit', { limitExceeded: true }],
    ['providerCtx', { ctxThrow: true }],
  ])('B-1: box2 call_started_at+PENDING 상태에서 %s 주입 -> UNKNOWN(CALL_INTERRUPTED)·환불 0·원장 유지', async (type, cfg: any) => {
    const db = createStrictMockDb({ contract: { in_flight: 2 }, shipment: { parcel_issue_pending: 2 } });
    const key = `b1-key-${type}-12345`;
    const opK = opKey(cc, 'parcel_issue', key);
    const issueId = `${opK}_2`;
    db.store.set(`Companies/${cc}/WaybillIssues/${issueId}`, {
      state: 'PENDING', call_started_at: 1050, carrier_code: 'CJ', shipment_id: 'ship-1',
      op_key: opK, charged_coins: 100, coin_ledger_id: 'ledger-b1',
    });
    db.store.set(`Companies/${cc}/CoinTransactions/ledger-b1`, { status: 'PROCESSING' });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_${opK}`, {
      operation: 'parcel_issue', schema: 'parcel_v1', state: 'PARTIAL', created_at: 1000, issue_ids: [`${opK}_1`, issueId], request_hash: hashOf(makeInput(2)),
    });
    db.store.set(`Companies/${cc}/WaybillIssues/${opK}_1`, { state: 'ISSUED', tracking_number: '68911111111' });

    if (cfg.nowMsSpy) {
      let t = 0; vi.spyOn(Date, 'now').mockImplementation(() => { t += 50000; return t; });
    } else if (cfg.limitExceeded) {
      vi.spyOn(parcelRateLimit, 'checkParcelLimit').mockResolvedValue({ ok: false, code: 'RATE_LIMITED', retryAfterSec: 60 });
    } else if (cfg.ctxThrow) {
      const origCtx = providerContextModule.buildProviderContext;
      let count = 0;
      vi.spyOn(providerContextModule, 'buildProviderContext').mockImplementation(async (...args) => {
        count++;
        if (count > 1) throw new Error('Post-charge ctx failed');
        return origCtx(...args);
      });
    }

    const res = await issueParcel(db, actor, makeInput(2), key, { nowMs: 130000, selectIssuerFn: () => mockIssuer() as any });
    const b2 = res.body.results.find((r: any) => r.issue_id === issueId);
    expect(b2.state).toBe('UNKNOWN'); expect(b2.error_code).toBe('CALL_INTERRUPTED');
    expect(db.store.get(`Companies/${cc}/CoinTransactions/ledger-b1`).status).toBe('PROCESSING');
    expect(db.store.get(`Companies/${cc}/System_Idempotency_Logs/usage_waybill_issue_${issueId}`)?.charge?.refunded).toBe(false);
  });

  it('B-2: box2 차감 예외 -> 60초 뒤 202 -> 200초 뒤 이어받아 둘 다 ISSUED·원장 2건·호출 각 1회', async () => {
    const db = createStrictMockDb({ pricing: { waybill_issue: { charging_enabled: true, included_per_month: 0, coins_per_extra: 100 } } });
    let failBox2 = true;
    const origReadUsage = meteredUsage.readUsageState;
    vi.spyOn(meteredUsage, 'readUsageState').mockImplementation(async (t, d, ctx) => {
      if (ctx.unitKey.endsWith('_2') && failBox2) throw new Error('Glitch on box2');
      return origReadUsage(t, d, ctx);
    });

    let calls = 0;
    const key = 'b2-resume-key-1234';
    await expect(issueParcel(db, actor, makeInput(2), key, { nowMs: 1000, selectIssuerFn: () => mockIssuer() as any })).rejects.toThrow('Glitch on box2');
    failBox2 = false;

    const res60 = await issueParcel(db, actor, makeInput(2), key, { nowMs: 61000, selectIssuerFn: () => mockIssuer() as any });
    expect(res60.status).toBe(202);

    let bSeq = 0;
    const resumeIssuer = mockIssuer({ onIssue: () => { calls++; bSeq++; }, getTracking: () => `6891234567${bSeq}` });
    const res200 = await issueParcel(db, actor, makeInput(2), key, { nowMs: 201000, selectIssuerFn: () => resumeIssuer as any });
    expect(res200.status).toBe(200);
    expect(res200.body.results.map((r: any) => r.state)).toEqual(['ISSUED', 'ISSUED']);
    expect(calls).toBe(2);

    const opK = opKey(cc, 'parcel_issue', key);
    const [i1, i2] = [db.store.get(`Companies/${cc}/WaybillIssues/${opK}_1`), db.store.get(`Companies/${cc}/WaybillIssues/${opK}_2`)];
    expect(db.store.get(`Companies/${cc}/CoinTransactions/${i1.coin_ledger_id}`)?.status).toBe('COMPLETED');
    expect(db.store.get(`Companies/${cc}/CoinTransactions/${i2.coin_ledger_id}`)?.status).toBe('COMPLETED');
  });

  it('B-3: 차감 경합 402 발생 시 같은 키 재요청도 402(INSUFFICIENT_COINS)', async () => {
    const db = createStrictMockDb();
    const origReadUsage = meteredUsage.readUsageState;
    vi.spyOn(meteredUsage, 'readUsageState').mockImplementation(async (t, d, ctx) => {
      if (ctx.unitKey.endsWith('_2')) throw Object.assign(new Error('INSUFFICIENT_TOKENS'), { code: 'INSUFFICIENT_TOKENS' });
      return origReadUsage(t, d, ctx);
    });

    const key = 'b3-coin-race-12345';
    await expect(issueParcel(db, actor, makeInput(2), key, { nowMs: 1000 })).rejects.toMatchObject({ status: 402, code: 'INSUFFICIENT_COINS' });
    await expect(issueParcel(db, actor, makeInput(2), key, { nowMs: 2000 })).rejects.toMatchObject({ status: 402, code: 'INSUFFICIENT_COINS' });
  });

  it.each([
    ['buildProviderContext', { ctxThrow: true, code: 'PROVIDER_OFF' }],
    ['checkParcelLimit', { limitThrow: true, code: 'RATE_LIMITED' }],
  ])('B-4: K6 호출 전 %s 예외 주입 시 FAILED·환불 1회', async (name, cfg: any) => {
    const db = createStrictMockDb({ pricing: { waybill_issue: { charging_enabled: true, included_per_month: 0, coins_per_extra: 100 } } });
    if (cfg.ctxThrow) {
      const origCtx = providerContextModule.buildProviderContext;
      let count = 0;
      vi.spyOn(providerContextModule, 'buildProviderContext').mockImplementation(async (...args) => {
        count++;
        if (count > 1) throw new Error('Post-charge ctx failed');
        return origCtx(...args);
      });
    } else if (cfg.limitThrow) {
      vi.spyOn(parcelRateLimit, 'checkParcelLimit').mockRejectedValueOnce(new Error('Limit service error'));
    }

    const key = `b4-${name}-1234567`;
    const res = await issueParcel(db, actor, makeInput(1), key, { nowMs: 1000, selectIssuerFn: () => mockIssuer() as any });
    expect(res.body.results[0].state).toBe('FAILED');
    expect(res.body.results[0].error_code).toBe(cfg.code);
    const opK = opKey(cc, 'parcel_issue', key);
    const issueDoc = db.store.get(`Companies/${cc}/WaybillIssues/${opK}_1`);
    expect(db.store.get(`Companies/${cc}/CoinTransactions/${issueDoc.coin_ledger_id}`)?.status).toBe('REFUNDED');
  });

  it('B-5: 같은 issue_id 재성공 시 ISSUED·원장 COMPLETED·succeeded+1 단언', async () => {
    const db = createStrictMockDb({ contract: { in_flight: 1 } });
    const issueId = 'b5-same-issue';
    db.store.set(`Companies/${cc}/Shipments/ship-1`, {
      order_status: 'READY', status: 'READY', branch_uid: 'br-hq', parcel_issue_pending: 1,
      waybills: [{ carrier_code: 'CJ', tracking_number: '68912345678', issue_id: issueId, boxes: 1 }],
    });
    db.store.set(`Companies/${cc}/WaybillIssues/${issueId}`, {
      state: 'PENDING', carrier_code: 'CJ', shipment_id: 'ship-1', op_key: 'b5-op',
      coin_ledger_id: 'ledger-b5', charged_coins: 100, usage_month: '202610',
    });
    db.store.set(`Companies/${cc}/CoinTransactions/ledger-b5`, { status: 'PROCESSING' });
    db.store.set(`Companies/${cc}/System_Idempotency_Logs/parcel_issue_b5-op`, {
      operation: 'parcel_issue', schema: 'parcel_v1', state: 'PENDING', issue_ids: [issueId],
    });

    const res = await finalizeBox(db, actor, {
      cc, issueId, result: { ok: true, trackingNumber: '68912345678', issueRef: 'ref-b5' }, nowMs: 1000,
    });
    expect(res.state).toBe('ISSUED');
    expect(db.store.get(`Companies/${cc}/WaybillIssues/${issueId}`).state).toBe('ISSUED');
    expect(db.store.get(`Companies/${cc}/CoinTransactions/ledger-b5`).status).toBe('COMPLETED');
    expect(db.store.get(`Companies/${cc}/UsageMonthly/202610`)?.waybill_issue?.succeeded).toBe(1);
  });
});
