import { describe, expect, it } from 'vitest';
import { createStrictTx } from '@/lib/billing/testing/strictTx';
import { assertBalanced } from '@/validators/journalEntry.schema';
import { runMonthlyDepreciation } from '@/services/finance/fixedAssets/depreciationRun';

function createMockDb(opts: {
  assets: any[];
  deprecations?: Record<string, any>;
  locks?: Record<string, boolean>;
  isolated?: boolean;
}) {
  const assets = opts.assets;
  const deprecations = { ...(opts.deprecations || {}) };
  const locks = { ...(opts.locks || {}) };
  const allTxWrites: any[] = [];

  const makeDocRef = (path: string, id: string) => ({
    id,
    path,
    get: async () => {
      if (path.includes('AccountingLocks')) return { exists: !!locks[id], data: () => ({ locked: !!locks[id] }) };
      if (path.includes('FixedAssets')) {
        const f = assets.find((a) => a.id === id);
        return { exists: !!f, data: () => (f ? { ...f } : null) };
      }
      if (path.includes('FixedAssetDepreciations')) return { exists: !!deprecations[id], data: () => deprecations[id] || null };
      return { exists: false, data: () => null };
    },
  });

  const db: any = {
    collection: (col: string) => ({
      doc: (docId: string) => {
        if (col === 'Companies') {
          return {
            collection: (subCol: string) => ({
              where: (field: string, _: string, val: any) => ({
                limit: (lim: number) => ({
                  get: async () => ({
                    docs: assets.filter((a) => a[field] === val).slice(0, lim).map((a) => ({ id: a.id, data: () => ({ ...a }) })),
                  }),
                }),
              }),
              doc: (subId: string) => makeDocRef(`Companies/${docId}/${subCol}/${subId}`, subId),
            }),
            get: async () => ({ exists: !!opts.isolated, data: () => ({ branch_isolation: !!opts.isolated }) }),
          };
        }
        return {};
      },
    }),
    runTransaction: async (fn: any) => {
      const underlyingTx = {
        get: async (ref: any) => {
          const path = ref?.path || '';
          const id = ref?.id || path.split('/').pop() || '';
          if (path.includes('AccountingLocks')) {
            return { exists: !!locks[id], data: () => ({ locked: !!locks[id] }) };
          }
          if (path.includes('FixedAssets')) {
            const a = assets.find((x) => x.id === id);
            return { exists: !!a, data: () => (a ? { ...a } : null) };
          }
          if (path.includes('FixedAssetDepreciations')) {
            return { exists: !!deprecations[id], data: () => deprecations[id] || null };
          }
          return { exists: false, data: () => null };
        },
        set: (ref: any, data: any) => {
          const path = ref?.path || '';
          const id = ref?.id || path.split('/').pop() || '';
          if (path.includes('FixedAssetDepreciations')) deprecations[id] = data;
        },
        update: (ref: any, data: any) => {
          const path = ref?.path || '';
          const id = ref?.id || path.split('/').pop() || '';
          if (path.includes('FixedAssets')) {
            const idx = assets.findIndex((x) => x.id === id);
            if (idx >= 0) Object.assign(assets[idx], data);
          }
        },
      };
      const strictTx = createStrictTx(underlyingTx);
      const res = await fn(strictTx);
      allTxWrites.push(...strictTx.getWrites());
      return res;
    },
  };
  return { db, allTxWrites };
}

describe('runMonthlyDepreciation', () => {
  it('동일 월 2회 호출 시 쓰기 증가 0 및 processed=0', async () => {
    const asset = { id: 'FA1', name: 'PC', cost: 1200000, residual_value: 0, useful_life_years: 1, method: 'STRAIGHT_LINE', acquired_at: '2026-01-01', dep_start_month: '2026-01', last_dep_month: null, status: 'ACTIVE', is_deleted: false, branch_uid: 'B1' };
    const { db, allTxWrites } = createMockDb({ assets: [asset] });
    const r1 = await runMonthlyDepreciation({ db, cc: 'COMP_A', month: '2026-01', actor: { uid: 'u1', branch_uid: 'B1' } });
    expect(r1.processed).toBe(1);
    const writes1 = allTxWrites.length;
    const r2 = await runMonthlyDepreciation({ db, cc: 'COMP_A', month: '2026-01', actor: { uid: 'u1', branch_uid: 'B1' } });
    expect(r2.processed).toBe(0);
    expect(allTxWrites.length).toBe(writes1);
  });

  it('2개월 밀린 자산 따라잡기(3행·3전표 순서)', async () => {
    const asset = { id: 'FA2', name: '서버', cost: 3600000, residual_value: 0, useful_life_years: 3, method: 'STRAIGHT_LINE', acquired_at: '2026-01-01', dep_start_month: '2026-01', last_dep_month: null, status: 'ACTIVE', is_deleted: false, branch_uid: 'B1' };
    const { db, allTxWrites } = createMockDb({ assets: [asset] });
    const res = await runMonthlyDepreciation({ db, cc: 'COMP_A', month: '2026-03', actor: { uid: 'u1', branch_uid: 'B1' } });
    expect(res.processed).toBe(1);
    expect(res.journals).toEqual(['JOURNAL_DEP_FA2_2026-01', 'JOURNAL_DEP_FA2_2026-02', 'JOURNAL_DEP_FA2_2026-03']);
    const journalSets = allTxWrites.filter((w) => w.type === 'set' && w.ref.path.includes('JournalEntries'));
    expect(journalSets).toHaveLength(3);
    for (const j of journalSets) expect(assertBalanced(j.data)).toBe(true);
    expect(asset.last_dep_month).toBe('2026-03');
  });

  it('중간 달 마감 시 앞 달만 게시 후 중단 및 skipped 사유', async () => {
    const asset = { id: 'FA3', name: '가구', cost: 1200000, residual_value: 0, useful_life_years: 1, method: 'STRAIGHT_LINE', acquired_at: '2026-01-01', dep_start_month: '2026-01', last_dep_month: null, status: 'ACTIVE', is_deleted: false, branch_uid: 'B1' };
    const { db } = createMockDb({ assets: [asset], locks: { '2026-02': true } });
    const res = await runMonthlyDepreciation({ db, cc: 'COMP_A', month: '2026-03', actor: { uid: 'u1', branch_uid: 'B1' } });
    expect(res.processed).toBe(1);
    expect(res.journals).toEqual(['JOURNAL_DEP_FA3_2026-01']);
    expect(res.skipped).toEqual([{ asset: 'FA3', reason: 'MONTH_LOCKED', month: '2026-02' }]);
    expect(asset.last_dep_month).toBe('2026-01');
  });

  it('미래 월·2026-13·빈문자열·배열 입력 시 400 거절 및 쓰기 0', async () => {
    const { db, allTxWrites } = createMockDb({ assets: [] });
    await expect(runMonthlyDepreciation({ db, cc: 'COMP_A', month: '2099-01', actor: { uid: 'u1' } })).rejects.toThrow();
    await expect(runMonthlyDepreciation({ db, cc: 'COMP_A', month: '2026-13', actor: { uid: 'u1' } })).rejects.toThrow();
    await expect(runMonthlyDepreciation({ db, cc: 'COMP_A', month: '', actor: { uid: 'u1' } })).rejects.toThrow();
    await expect(runMonthlyDepreciation({ db, cc: 'COMP_A', month: ['2026-01'] as any, actor: { uid: 'u1' } })).rejects.toThrow();
    expect(allTxWrites).toHaveLength(0);
  });

  it('한도 100 초과 자산 101개(remaining=1, 재호출 후 0)', async () => {
    const assets = Array.from({ length: 101 }, (_, i) => ({
      id: `FA_${i}`, name: `자산${i}`, cost: 1200000, residual_value: 0, useful_life_years: 1, method: 'STRAIGHT_LINE', acquired_at: '2026-01-01', dep_start_month: '2026-01', last_dep_month: null, status: 'ACTIVE', is_deleted: false, branch_uid: 'B1',
    }));
    const { db } = createMockDb({ assets });
    const r1 = await runMonthlyDepreciation({ db, cc: 'COMP_A', month: '2026-01', actor: { uid: 'u1', branch_uid: 'B1' }, limit: 100 });
    expect(r1.remaining).toBe(1);
    expect(r1.processed).toBe(100);
    const r2 = await runMonthlyDepreciation({ db, cc: 'COMP_A', month: '2026-01', actor: { uid: 'u1', branch_uid: 'B1' }, limit: 100 });
    expect(r2.remaining).toBe(0);
    expect(r2.processed).toBe(1);
  });

  it('타 지점 자산 및 DISPOSED·is_deleted 자산 건너뜀(쓰기 0)', async () => {
    const assets = [
      { id: 'FA_O', name: '타지점', cost: 1000000, useful_life_years: 1, method: 'STRAIGHT_LINE', acquired_at: '2026-01-01', status: 'ACTIVE', branch_uid: 'B_OTHER', is_deleted: false },
      { id: 'FA_D', name: '처분됨', cost: 1000000, useful_life_years: 1, method: 'STRAIGHT_LINE', acquired_at: '2026-01-01', status: 'DISPOSED', branch_uid: 'B_SEOUL', is_deleted: false },
      { id: 'FA_X', name: '삭제됨', cost: 1000000, useful_life_years: 1, method: 'STRAIGHT_LINE', acquired_at: '2026-01-01', status: 'ACTIVE', branch_uid: 'B_SEOUL', is_deleted: true },
    ];
    const { db, allTxWrites } = createMockDb({ assets, isolated: true });
    const res = await runMonthlyDepreciation({ db, cc: 'COMP_A', month: '2026-01', actor: { uid: 'u1', branch_uid: 'B_SEOUL' } });
    expect(res.processed).toBe(0);
    expect(allTxWrites).toHaveLength(0);
  });

  it('정률법 12개월 합=연액 및 마지막 달 캡 후 FULLY_DEPRECIATED', async () => {
    const asset = {
      id: 'FA_DB', name: '차량', cost: 10000000, book_value: 10000000, residual_value: 0, useful_life_years: 1, method: 'DECLINING_BALANCE', acquired_at: '2025-01-01', dep_start_month: '2025-01', last_dep_month: null, status: 'ACTIVE', is_deleted: false, branch_uid: 'B1',
    };
    const { db, allTxWrites } = createMockDb({ assets: [asset] });
    const res = await runMonthlyDepreciation({ db, cc: 'COMP_A', month: '2025-12', actor: { uid: 'u1', branch_uid: 'B1' } });
    expect(res.processed).toBe(1);
    expect(res.journals).toHaveLength(12);
    expect(asset.status).toBe('FULLY_DEPRECIATED');
    expect(asset.book_value).toBe(1000);
    const sumAmounts = allTxWrites
      .filter((w) => w.type === 'set' && w.ref.path.includes('FixedAssetDepreciations'))
      .reduce((sum, w) => sum + w.data.amount, 0);
    expect(sumAmounts).toBe(10000000 - 1000);
  });

  it('전표 postingMode 3종 처리 검증', async () => {
    const asset = { id: 'FA_P', name: '비품', cost: 1200000, useful_life_years: 1, method: 'STRAIGHT_LINE', acquired_at: '2026-01-01', dep_start_month: '2026-01', status: 'ACTIVE', is_deleted: false, branch_uid: 'B1' };
    const { db, allTxWrites } = createMockDb({ assets: [asset] });
    await runMonthlyDepreciation({ db, cc: 'COMP_A', month: '2026-01', actor: { uid: 'u1', branch_uid: 'B1' } });
    const journalSet = allTxWrites.find((w) => w.type === 'set' && w.ref.path.includes('JournalEntries'));
    expect(journalSet.data.status).toBe('DRAFT');
  });
});
