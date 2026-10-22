import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { withCollectionGroup } from './testing/tradeSweepDb';
import { sweepExpiredTradeIdempotency, IDEM_SWEEP_BATCH } from './tradeIdemSweep';

describe('tradeIdemSweep', () => {
  const nowMs = 2_000_000;
  const cc = 'COMP_IDEM_TEST';
  let tdb: ReturnType<typeof makeTradeTestDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    tdb = makeTradeTestDb();
    withCollectionGroup(tdb);
  });

  it('만료된 문서(=now, now-1) 삭제 및 미래(now+1)·누락·문자열 유지', async () => {
    tdb.seed(`Companies/${cc}/TradeIdempotency/create_1`, { expires_at: nowMs });
    tdb.seed(`Companies/${cc}/TradeIdempotency/lc_create_2`, { expires_at: nowMs - 1 });
    tdb.seed(`Companies/${cc}/TradeIdempotency/lccheck_3`, { expires_at: nowMs - 100 });
    tdb.seed(`Companies/${cc}/TradeIdempotency/future_4`, { expires_at: nowMs + 1 });
    tdb.seed(`Companies/${cc}/TradeIdempotency/no_exp_5`, { foo: 'bar' });
    tdb.seed(`Companies/${cc}/TradeIdempotency/str_exp_6`, { expires_at: '2026-10-10' });

    const res = await sweepExpiredTradeIdempotency(tdb.db, { nowMs });
    expect(res.deleted).toBe(3);
    expect(res.remaining).toBe(false);

    expect(tdb.read(`Companies/${cc}/TradeIdempotency/create_1`)).toBeNull();
    expect(tdb.read(`Companies/${cc}/TradeIdempotency/lc_create_2`)).toBeNull();
    expect(tdb.read(`Companies/${cc}/TradeIdempotency/lccheck_3`)).toBeNull();
    expect(tdb.read(`Companies/${cc}/TradeIdempotency/future_4`)).not.toBeNull();
    expect(tdb.read(`Companies/${cc}/TradeIdempotency/no_exp_5`)).not.toBeNull();
    expect(tdb.read(`Companies/${cc}/TradeIdempotency/str_exp_6`)).not.toBeNull();
  });

  it('201건인 경우 200건 삭제 및 remaining:true', async () => {
    for (let i = 1; i <= 201; i++) {
      tdb.seed(`Companies/${cc}/TradeIdempotency/item_${i}`, { expires_at: nowMs - 500 + i });
    }
    const res = await sweepExpiredTradeIdempotency(tdb.db, { nowMs });
    expect(res.deleted).toBe(200);
    expect(res.remaining).toBe(true);
  });

  it('경로 모양 다른 문서(Other/x/TradeIdempotency/y) 및 System_Idempotency_Logs 유지', async () => {
    tdb.seed(`Other/x/TradeIdempotency/other_1`, { expires_at: nowMs - 10 });
    tdb.seed(`Companies/${cc}/System_Idempotency_Logs/usage_log_1`, { expires_at: nowMs - 10 });

    const res = await sweepExpiredTradeIdempotency(tdb.db, { nowMs });
    expect(res.deleted).toBe(0);
    expect(tdb.read(`Other/x/TradeIdempotency/other_1`)).not.toBeNull();
    expect(tdb.read(`Companies/${cc}/System_Idempotency_Logs/usage_log_1`)).not.toBeNull();
  });

  it('쿼리 실패 시 reject', async () => {
    withCollectionGroup(tdb, { failQueryWith: new Error('index fail') });
    await expect(sweepExpiredTradeIdempotency(tdb.db, { nowMs })).rejects.toThrow('index fail');
  });
});
