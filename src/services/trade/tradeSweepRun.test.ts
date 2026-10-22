import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { withCollectionGroup } from './testing/tradeSweepDb';
import { sweepStuckExtractions, tradeCompanyCodeOf } from './tradeSweepRun';
import { usageMonthId } from '@/lib/usage/usageFeatures';

describe('tradeSweepRun', () => {
  const nowMs = 1_000_000;
  const deadlineMs = nowMs + 40_000;
  const nowFn = () => nowMs;
  const month = usageMonthId(new Date(nowMs));
  let tdb: ReturnType<typeof makeTradeTestDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    tdb = makeTradeTestDb();
    withCollectionGroup(tdb);
  });

  function seedDoc(cc: string, id: string, overrides: Record<string, any> = {}) {
    if (!tdb.read(`Companies/${cc}`)) {
      tdb.seed(`Companies/${cc}`, { name: cc });
    }
    tdb.seed(`Companies/${cc}/TradeDocuments/${id}`, {
      status: 'EXTRACTING', lease_until: nowMs - 65_000, charge_key: `trade_extract:${id}:1`,
      attempts: 1, rev: 1, page_count: 1, ...overrides,
    });
  }

  function seedCoin(cc: string, unitKey: string, ledgerId = 'ledg_1', refunded = false) {
    tdb.seed(`Companies/${cc}/System_Idempotency_Logs/usage_trade_doc_${unitKey}`, {
      schema: 'usage_v1', feature: 'trade_doc', unit_key: unitKey,
      charge: { mode: 'COIN', units: 1, charged_units: 1, coins: 10, coins_per_unit: 10, month, ledger_id: ledgerId, refunded },
    });
    tdb.seed(`Companies/${cc}/Token_Lots/${ledgerId}`, {
      lot_id: ledgerId, status: 'DEPLETED', available_tokens: 0, original_tokens: 10, expires_at: new Date(nowMs + 100000),
    });
  }

  it('멈춘 서류 3건(회사 2곳) 환불 및 remaining:false', async () => {
    seedDoc('c1', 'd1'); seedCoin('c1', 'trade_extract:d1:1', 'l1');
    seedDoc('c1', 'd2'); seedCoin('c1', 'trade_extract:d2:1', 'l2');
    seedDoc('c2', 'd3'); seedCoin('c2', 'trade_extract:d3:1', 'l3');

    const res = await sweepStuckExtractions(tdb.db, { nowMs, deadlineMs, nowFn });
    expect(res.refunded).toBe(3);
    expect(res.processed).toBe(3);
    expect(res.remaining).toBe(false);
  });

  it('유예 안 지난 서류 및 타 상태는 후보 제외', async () => {
    seedDoc('c1', 'd-fresh', { lease_until: nowMs - 30_000 });
    seedDoc('c1', 'd-ext', { status: 'EXTRACTED' });
    seedDoc('c1', 'd-ret', { status: 'RETRYING' });
    seedDoc('c1', 'd-up', { status: 'UPLOADING' });
    const res = await sweepStuckExtractions(tdb.db, { nowMs, deadlineMs, nowFn });
    expect(res.processed).toBe(0);
    expect(tdb.writes.length).toBe(0);
  });

  it('21건 -> 20건 처리 및 remaining:true 후 재호출 1건', async () => {
    for (let i = 1; i <= 21; i++) {
      const id = `doc-${i}`;
      seedDoc('c1', id, { lease_until: nowMs - 70_000 + i });
      seedCoin('c1', `trade_extract:${id}:1`, `ledg_${i}`);
    }
    const r1 = await sweepStuckExtractions(tdb.db, { nowMs, deadlineMs, nowFn });
    expect(r1.processed).toBe(20);
    expect(r1.remaining).toBe(true);

    const r2 = await sweepStuckExtractions(tdb.db, { nowMs, deadlineMs, nowFn });
    expect(r2.processed).toBe(1);
    expect(r2.remaining).toBe(false);
  });

  it('문서별 독립: 1건 실패해도 나머지 정상 처리', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    seedDoc('c1', 'd-ok1'); seedCoin('c1', 'trade_extract:d-ok1:1', 'l1');
    seedDoc('c1', 'd-bad');
    tdb.seed(`Companies/c1/System_Idempotency_Logs/usage_trade_doc_trade_extract:d-bad:1`, {
      schema: 'usage_v1', feature: 'trade_doc', unit_key: 'trade_extract:d-bad:1',
      charge: {
        mode: 'COIN', units: 1, charged_units: 1, coins: 10, month,
        get corrupt() { throw new Error('corrupted charge log'); },
      },
    });
    seedDoc('c1', 'd-ok2'); seedCoin('c1', 'trade_extract:d-ok2:1', 'l2');

    const res = await sweepStuckExtractions(tdb.db, { nowMs, deadlineMs, nowFn });
    expect(res.refunded).toBe(2);
    expect(res.failed).toBe(1);
    expect(errSpy).toHaveBeenCalledWith('[trade-sweep] doc failed');
    errSpy.mockRestore();
  });

  it('무효 키 건 라운드 반복 처리', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    seedDoc('c1', 'd-inv', { charge_key: 'invalid key', lease_until: nowMs - 90_000 });
    for (let i = 1; i <= 20; i++) {
      const id = `d-valid-${i}`;
      seedDoc('c1', id, { lease_until: nowMs - 80_000 + i });
      seedCoin('c1', `trade_extract:${id}:1`, `l_${i}`);
    }
    const res = await sweepStuckExtractions(tdb.db, { nowMs, deadlineMs, nowFn });
    expect(res.refunded).toBe(20);
    expect(res.skipped_invalid_key).toBe(1);

    const r2 = await sweepStuckExtractions(tdb.db, { nowMs, deadlineMs, nowFn });
    expect(r2.skipped_invalid_key).toBe(0);
    expect(r2.processed).toBe(0);
  });

  it('인덱스 미배포 흉내 시 오류 throw', async () => {
    const err = Object.assign(new Error('9 FAILED_PRECONDITION: index'), { code: 9 });
    withCollectionGroup(tdb, { failQueryWith: err });
    await expect(sweepStuckExtractions(tdb.db, { nowMs, deadlineMs, nowFn })).rejects.toThrow('9 FAILED_PRECONDITION');
    expect(tdb.writes.length).toBe(0);
  });

  it('deadlineMs 초과 / 경로 불일치 / 로그 없음 / 혼합 집계', async () => {
    seedDoc('c1', 'd-late');
    const rLate = await sweepStuckExtractions(tdb.db, { nowMs, deadlineMs, nowFn: () => deadlineMs + 1 });
    expect(rLate.processed).toBe(0);
    expect(rLate.remaining).toBe(true);

    seedDoc('c1', 'd-other');
    tdb.seed(`Other/x/TradeDocuments/d-other`, tdb.read(`Companies/c1/TradeDocuments/d-other`));
    (tdb.db as any).docs.delete(`Companies/c1/TradeDocuments/d-other`);
    const rOther = await sweepStuckExtractions(tdb.db, { nowMs, deadlineMs, nowFn });
    expect(rOther.skipped).toBe(1);

    seedDoc('c1', 'd-nochg');
    seedDoc('c1', 'd-al'); seedCoin('c1', 'trade_extract:d-al:1', 'l-al', true);
    const rMix = await sweepStuckExtractions(tdb.db, { nowMs, deadlineMs, nowFn });
    expect(rMix.no_charge).toBe(1);
    expect(rMix.already_refunded).toBe(1);
  });

  it('동시 2번 호출 시 환불 총 1회', async () => {
    seedDoc('c1', 'd-race'); seedCoin('c1', 'trade_extract:d-race:1', 'l-race');
    const [r1, r2] = await Promise.all([
      sweepStuckExtractions(tdb.db, { nowMs, deadlineMs, nowFn }),
      sweepStuckExtractions(tdb.db, { nowMs, deadlineMs, nowFn }),
    ]);
    expect(r1.refunded + r2.refunded).toBe(1);
  });

  it('tradeCompanyCodeOf 검증', () => {
    expect(tradeCompanyCodeOf({ parent: { id: 'TradeDocuments', parent: { id: 'c1', parent: { id: 'Companies' } } } })).toBe('c1');
    expect(tradeCompanyCodeOf({ parent: { id: 'Other', parent: { id: 'c1', parent: { id: 'Companies' } } } })).toBeNull();
    expect(tradeCompanyCodeOf(null)).toBeNull();
    expect(tradeCompanyCodeOf({})).toBeNull();
  });
});
