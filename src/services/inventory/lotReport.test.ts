import { describe, it, expect } from 'vitest';
import { buildLotReport } from './lotReport';
import type { LotReadCtx } from '@/lib/inventory/lots/lotReadAuth';

function createMockReportDb(store: { stats?: Record<string, any>; movements?: any[] }) {
  return {
    collection: (c1: string) => ({
      doc: (d1: string) => ({
        collection: (c2: string) => {
          if (c2 === 'LotMonthStats') {
            return {
              doc: (mId: string) => ({
                id: mId,
                get: async () => ({
                  exists: Boolean(store.stats && store.stats[mId]),
                  data: () => (store.stats ? store.stats[mId] : undefined),
                }),
              }),
            };
          }
          if (c2 === 'LotMovements') {
            return {
              where: (f1: string, _op1: string, v1: any) => ({
                where: (f2: string, _op2: string, v2: any) => ({
                  limit: (n: number) => ({
                    get: async () => {
                      const all = (store.movements || []).filter(
                        (m: any) => (m.company_code || d1) === d1 && m[f1] === v1 && m[f2] === v2
                      );
                      const limited = all.slice(0, n);
                      return { docs: limited.map((d: any, i: number) => ({ id: d.id || `M_${i}`, data: () => d })) };
                    },
                  }),
                }),
              }),
            };
          }
          return {};
        },
      }),
    }),
  };
}

describe('lotReport service (buildLotReport)', () => {
  const nowMs = new Date('2026-10-22T10:00:00+09:00').getTime();
  const baseCtx: LotReadCtx = {
    db: createMockReportDb({}),
    cc: 'CC',
    uid: 'u1',
    userData: {},
    scope: 'ALL',
    canViewSales: true,
    nowMs,
  };

  it('통계 있는 달 정상 및 전월 비율', async () => {
    const db = createMockReportDb({
      stats: {
        '2026-10': { lot_out_qty: 100, assigned_qty: 80, unassigned_qty: 20 },
        '2026-09': { lot_out_qty: 100, unassigned_qty: 15 },
      },
    });
    const res = await buildLotReport({ ...baseCtx, db }, '2026-10');
    expect(res.assigned_qty).toBe(80);
    expect(res.unassigned_qty).toBe(20);
    expect(res.ratio).toBe(0.2);
    expect(res.prev_month_ratio).toBe(0.15);
    expect(res.truncated_types).toEqual([]);
  });

  it('통계 없는 달: OUT 및 OUT_DIRECT 합으로 지정 수량 계산(미지정 100% 방지)', async () => {
    const movements = [
      { type: 'OUT', month: '2026-10', qty: 70 },
      { type: 'OUT_DIRECT', month: '2026-10', qty: 10 },
      { type: 'OUT_UNASSIGNED', month: '2026-10', qty: 20, unresolved: true, inventory_item_id: 'I1', item_name: '품목1', by: 'u1' },
    ];
    const db = createMockReportDb({ movements });
    const res = await buildLotReport({ ...baseCtx, db }, '2026-10');
    expect(res.assigned_qty).toBe(80);
    expect(res.unassigned_qty).toBe(20);
    expect(res.lot_out_qty).toBe(100);
    expect(res.ratio).toBe(0.2);
  });

  it('이동 기록 2001건 → 2000건 제한 및 truncated_types 기록', async () => {
    const movements = Array.from({ length: 2001 }, (_, i) => ({
      id: `M_${i}`,
      type: 'OUT_UNASSIGNED',
      month: '2026-10',
      qty: 1,
      unresolved: true,
    }));
    const db = createMockReportDb({ movements });
    const res = await buildLotReport({ ...baseCtx, db }, '2026-10');
    expect(res.truncated_types).toContain('OUT_UNASSIGNED');
    expect(res.unassigned_qty).toBe(2000);
  });

  it('scope !== ALL 이면 403 REPORT_COMPANY_WIDE_ONLY', async () => {
    const branchCtx: LotReadCtx = { ...baseCtx, scope: ['BRANCH_1'] };
    await expect(buildLotReport(branchCtx, '2026-10')).rejects.toThrow('REPORT_COMPANY_WIDE_ONLY');
  });

  it('월 형식 오류(2026-13, 2019-12, 미래 달) 400 INVALID_MONTH', async () => {
    for (const m of ['2026-13', '2019-12', '2026-11']) {
      await expect(buildLotReport(baseCtx, m)).rejects.toThrow('INVALID_MONTH');
    }
  });

  it('빈 달 0 표 반환', async () => {
    const db = createMockReportDb({});
    const res = await buildLotReport({ ...baseCtx, db }, '2026-05');
    expect(res.month).toBe('2026-05');
    expect(res.lot_out_qty).toBe(0);
    expect(res.assigned_qty).toBe(0);
    expect(res.unassigned_qty).toBe(0);
    expect(res.ratio).toBe(0);
    expect(res.by_item).toEqual([]);
    expect(res.by_user).toEqual([]);
  });

  it('타사 데이터 격리 및 KST 자정 월 경계 필터링', async () => {
    const movements = [
      { type: 'OUT_UNASSIGNED', month: '2026-10', qty: 5, company_code: 'OTHER' },
      { type: 'OUT_UNASSIGNED', month: '2026-10', qty: 10, company_code: 'CC' },
      { type: 'OUT_UNASSIGNED', month: '2026-11', qty: 30, company_code: 'CC' },
    ];
    const db = createMockReportDb({ movements });
    const res = await buildLotReport({ ...baseCtx, db }, '2026-10');
    expect(res.unassigned_qty).toBe(10);
  });
});
