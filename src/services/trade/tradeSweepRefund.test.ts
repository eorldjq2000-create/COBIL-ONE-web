import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeTradeTestDb } from './testing/tradeTestDb';
import { sweepStuckExtraction } from './tradeSweepRefund';
import { usageMonthId } from '@/lib/usage/usageFeatures';

const mocks = vi.hoisted(() => ({ checkRateLimit: vi.fn() }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));

describe('tradeSweepRefund', () => {
  const cc = 'COMP_SWEEP_TEST';
  const nowMs = 1_000_000;
  const month = usageMonthId(new Date(nowMs));
  let tdb: ReturnType<typeof makeTradeTestDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    tdb = makeTradeTestDb();
    const origSet = tdb.db._setDoc.bind(tdb.db);
    tdb.db._setDoc = (path: string, data: any, opts?: any) => {
      const target: Record<string, any> = opts?.merge && tdb.db._getDoc(path).exists ? (tdb.db._getDoc(path).data() || {}) : {};
      const resolveVal = (val: any, prev: any) => {
        if (!val) return val;
        if (val.operand !== undefined || val.type === 'increment') {
          const num = typeof val.operand === 'number' ? val.operand : (typeof val.value === 'number' ? val.value : 0);
          return (typeof prev === 'number' ? prev : 0) + num;
        }
        return val.type === 'serverTimestamp' ? new Date() : val;
      };
      for (const [k, v] of Object.entries(data)) {
        target[k] = resolveVal(v, target[k]);
      }
      tdb.db.docs.set(path, target);
    };
    tdb.seed(`Companies/${cc}`, { name: 'TestCo' });
  });

  function seedDoc(id: string, overrides: Record<string, any> = {}) {
    tdb.seed(`Companies/${cc}/TradeDocuments/${id}`, {
      status: 'EXTRACTING', lease_until: nowMs - 61_000, charge_key: `trade_extract:${id}:1`,
      attempts: 1, rev: 1, page_count: 2, ...overrides,
    });
  }

  function seedCoinCharge(unitKey: string, ledgerId = 'ledg_1', refunded = false) {
    tdb.seed(`Companies/${cc}/System_Idempotency_Logs/usage_trade_doc_${unitKey}`, {
      schema: 'usage_v1', feature: 'trade_doc', unit_key: unitKey,
      charge: { mode: 'COIN', units: 1, charged_units: 1, coins: 10, coins_per_unit: 10, month, ledger_id: ledgerId, refunded },
    });
    tdb.seed(`Companies/${cc}/Token_Lots/${ledgerId}`, {
      lot_id: ledgerId, status: 'DEPLETED', available_tokens: 0, original_tokens: 10, expires_at: new Date(nowMs + 100000),
    });
  }

  it('정상 코인 건: 환불 및 서류 FAILED 닫기', async () => {
    const docId = 'doc-coin';
    seedDoc(docId);
    seedCoinCharge(`trade_extract:${docId}:1`);

    const res = await sweepStuckExtraction(tdb.db, { cc, docId, nowMs });
    expect(res).toBe('REFUNDED');

    const d = tdb.read(`Companies/${cc}/TradeDocuments/${docId}`);
    expect(d.status).toBe('FAILED');
    expect(d.error?.code).toBe('TIMEOUT');
    expect(d.lease_until).toBeNull();
    expect(d.charge_key).toBe(`trade_extract:${docId}:2`);
    expect(d.updated_at).toBe(nowMs);
    expect(d.rev).toBe(2);

    const log = tdb.read(`Companies/${cc}/System_Idempotency_Logs/usage_trade_doc_trade_extract:${docId}:1`);
    expect(log.charge.refunded).toBe(true);

    const re = await sweepStuckExtraction(tdb.db, { cc, docId, nowMs });
    expect(re).toBe('SKIPPED');
  });

  it('체험 건: UsageTrials 차감 복원', async () => {
    const docId = 'doc-trial';
    seedDoc(docId);
    tdb.seed(`Companies/${cc}/Settings/UsageTrials`, { trade_doc_used: 3 });
    tdb.seed(`Companies/${cc}/System_Idempotency_Logs/usage_trade_doc_trade_extract:${docId}:1`, {
      schema: 'usage_v1', feature: 'trade_doc', unit_key: `trade_extract:${docId}:1`,
      charge: { mode: 'TRIAL', units: 1, charged_units: 0, coins: 0, month, refunded: false },
    });

    const res = await sweepStuckExtraction(tdb.db, { cc, docId, nowMs });
    expect(res).toBe('REFUNDED');
    const trials = tdb.read(`Companies/${cc}/Settings/UsageTrials`);
    expect(trials.trade_doc_used).toBe(2);
  });

  it('이미 환불된 로그 / 로그 없음 건', async () => {
    seedDoc('doc-al');
    seedCoinCharge('trade_extract:doc-al:1', 'ledg_al', true);
    const r1 = await sweepStuckExtraction(tdb.db, { cc, docId: 'doc-al', nowMs });
    expect(r1).toBe('ALREADY_REFUNDED');
    const d1 = tdb.read(`Companies/${cc}/TradeDocuments/doc-al`);
    expect(d1.status).toBe('FAILED');

    seedDoc('doc-no');
    const r2 = await sweepStuckExtraction(tdb.db, { cc, docId: 'doc-no', nowMs });
    expect(r2).toBe('NO_CHARGE');
    const d2 = tdb.read(`Companies/${cc}/TradeDocuments/doc-no`);
    expect(d2.status).toBe('FAILED');
  });

  it('경계값 및 스킵 변형', async () => {
    seedDoc('d-exact', { lease_until: nowMs - 60_000 });
    seedCoinCharge('trade_extract:d-exact:1');
    expect(await sweepStuckExtraction(tdb.db, { cc, docId: 'd-exact', nowMs })).toBe('REFUNDED');

    seedDoc('d-wait', { lease_until: nowMs - 59_999 });
    expect(await sweepStuckExtraction(tdb.db, { cc, docId: 'd-wait', nowMs })).toBe('SKIPPED');

    seedDoc('d-old', { lease_until: nowMs - 60_001 });
    seedCoinCharge('trade_extract:d-old:1');
    expect(await sweepStuckExtraction(tdb.db, { cc, docId: 'd-old', nowMs })).toBe('REFUNDED');

    for (const st of ['EXTRACTED', 'RETRYING', 'FAILED', 'UPLOADED', 'CONFIRMED', 'UPLOADING']) {
      seedDoc(`d-${st}`, { status: st });
      expect(await sweepStuckExtraction(tdb.db, { cc, docId: `d-${st}`, nowMs })).toBe('SKIPPED');
    }
  });

  it('무효 키: SKIPPED_INVALID_KEY 서류만 FAILED 닫기', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const badKey of [' ', '%2C', '', 'x'.repeat(201), 'a b', '한글']) {
      const docId = `bad-${Math.random().toString(36).slice(2, 6)}`;
      seedDoc(docId, { charge_key: badKey });
      const res = await sweepStuckExtraction(tdb.db, { cc, docId, nowMs });
      expect(res).toBe('SKIPPED_INVALID_KEY');
      const d = tdb.read(`Companies/${cc}/TradeDocuments/${docId}`);
      expect(d.status).toBe('FAILED');
      expect(d.sweep_note).toBe('INVALID_CHARGE_KEY');
      expect(d.failed_at).toBe(nowMs);
      expect(d.charge_key).toBe(badKey);
      expect(await sweepStuckExtraction(tdb.db, { cc, docId, nowMs })).toBe('SKIPPED');
    }
    expect(errSpy).toHaveBeenCalledWith('[trade-sweep] invalid charge key');
    errSpy.mockRestore();
  });

  it('유효 키 경계 / 사이 커밋 / page_count 예외', async () => {
    const k200 = 'a'.repeat(200);
    seedDoc('d-k200', { charge_key: k200 });
    seedCoinCharge(k200);
    expect(await sweepStuckExtraction(tdb.db, { cc, docId: 'd-k200', nowMs })).toBe('REFUNDED');

    seedDoc('d-sym', { charge_key: 'a:b.c_d-e' });
    seedCoinCharge('a:b.c_d-e');
    expect(await sweepStuckExtraction(tdb.db, { cc, docId: 'd-sym', nowMs })).toBe('REFUNDED');

    seedDoc('d-race');
    seedCoinCharge('trade_extract:d-race:1');
    tdb.beforeNextTx(() => {
      const cur = tdb.read(`Companies/${cc}/TradeDocuments/d-race`);
      tdb.seed(`Companies/${cc}/TradeDocuments/d-race`, { ...cur, status: 'EXTRACTED' });
    });
    expect(await sweepStuckExtraction(tdb.db, { cc, docId: 'd-race', nowMs })).toBe('SKIPPED');

    // page_count 누락 및 '5'
    seedDoc('d-nopage', { page_count: undefined });
    seedCoinCharge('trade_extract:d-nopage:1');
    expect(await sweepStuckExtraction(tdb.db, { cc, docId: 'd-nopage', nowMs })).toBe('REFUNDED');
  });
});
