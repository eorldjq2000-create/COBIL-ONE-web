import { describe, it, expect } from 'vitest';
import { listUnassigned } from './lotUnassignedList';
import type { LotReadCtx } from '@/lib/inventory/lots/lotReadAuth';

function createMockDb(movements: Array<{ id: string; [k: string]: any }>, requestedCc?: string) {
  return {
    collection: (col: string) => ({
      doc: (ccId: string) => {
        if (requestedCc && ccId !== requestedCc) {
          return {
            collection: () => ({
              where: () => ({
                where: () => ({
                  limit: () => ({ get: async () => ({ docs: [] }) }),
                  where: () => ({ limit: () => ({ get: async () => ({ docs: [] }) }) }),
                }),
              }),
            }),
          };
        }
        return {
          collection: (_subCol: string) => {
            const queryFilter: { type?: string; unresolved?: boolean; month?: string } = {};
            const chain: any = {
              where: (field: string, _op: string, val: any) => {
                if (field === 'type') queryFilter.type = val;
                if (field === 'unresolved') queryFilter.unresolved = val;
                if (field === 'month') queryFilter.month = val;
                return chain;
              },
              limit: (n: number) => ({
                get: async () => {
                  const filtered = movements.filter((m) => {
                    if (queryFilter.type !== undefined && m.type !== queryFilter.type) return false;
                    if (queryFilter.unresolved !== undefined && m.unresolved !== queryFilter.unresolved) return false;
                    if (queryFilter.month !== undefined && m.month !== queryFilter.month) return false;
                    return true;
                  });
                  return {
                    docs: filtered.slice(0, n).map((d) => ({
                      id: d.id,
                      data: () => d,
                    })),
                  };
                },
              }),
            };
            return chain;
          },
        };
      },
    }),
  };
}

describe('lotUnassignedList', () => {
  const baseCtx: LotReadCtx = {
    db: null,
    cc: 'CC-TEST',
    uid: 'U1',
    userData: { role: 'staff' },
    scope: 'ALL',
    canViewSales: true,
    nowMs: 1760000000000,
  };

  it('open/closed 필터 및 잘못된 상태 400 에러', async () => {
    const data = [
      { id: 'M1', type: 'OUT_UNASSIGNED', unresolved: true, at: new Date('2026-10-01T00:00:00Z') },
      { id: 'M2', type: 'OUT_UNASSIGNED', unresolved: false, at: new Date('2026-10-02T00:00:00Z') },
    ];
    const db = createMockDb(data);

    const openRes = await listUnassigned({ ...baseCtx, db }, { status: 'open', month: null });
    expect(openRes.rows).toHaveLength(1);
    expect(openRes.rows[0].movement_id).toBe('M1');

    const closedRes = await listUnassigned({ ...baseCtx, db }, { status: 'closed', month: null });
    expect(closedRes.rows).toHaveLength(1);
    expect(closedRes.rows[0].movement_id).toBe('M2');

    await expect(listUnassigned({ ...baseCtx, db }, { status: 'invalid' as any, month: null })).rejects.toThrow('INVALID_STATUS');
  });

  it('month 필터 및 잘못된 월 형식 400 에러', async () => {
    const data = [
      { id: 'M1', type: 'OUT_UNASSIGNED', unresolved: true, month: '2026-09', at: 100 },
      { id: 'M2', type: 'OUT_UNASSIGNED', unresolved: true, month: '2026-10', at: 200 },
    ];
    const db = createMockDb(data);

    const res = await listUnassigned({ ...baseCtx, db }, { status: 'open', month: '2026-10' });
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].movement_id).toBe('M2');

    await expect(listUnassigned({ ...baseCtx, db }, { status: 'open', month: '2026-13' })).rejects.toThrow('INVALID_MONTH');
    await expect(listUnassigned({ ...baseCtx, db }, { status: 'open', month: 'invalid' })).rejects.toThrow('INVALID_MONTH');
  });

  it('at 기준 최신순 내림차순 정렬', async () => {
    const data = [
      { id: 'M-OLD', type: 'OUT_UNASSIGNED', unresolved: true, at: new Date('2026-10-01T10:00:00Z') },
      { id: 'M-NEW', type: 'OUT_UNASSIGNED', unresolved: true, at: new Date('2026-10-02T10:00:00Z') },
    ];
    const db = createMockDb(data);

    const res = await listUnassigned({ ...baseCtx, db }, { status: 'open', month: null });
    expect(res.rows[0].movement_id).toBe('M-NEW');
    expect(res.rows[1].movement_id).toBe('M-OLD');
  });

  it('501건 -> 500건으로 자르고 truncated: true 반환', async () => {
    const data = Array.from({ length: 501 }, (_, i) => ({
      id: `M-${i}`,
      type: 'OUT_UNASSIGNED',
      unresolved: true,
      at: i,
    }));
    const db = createMockDb(data);

    const res = await listUnassigned({ ...baseCtx, db }, { status: 'open', month: null });
    expect(res.rows).toHaveLength(500);
    expect(res.truncated).toBe(true);
  });

  it('지점 격리: scope 밖의 데이터는 제외됨', async () => {
    const data = [
      { id: 'M-HQ', type: 'OUT_UNASSIGNED', unresolved: true, branch_uid: 'BR-1', at: 100 },
      { id: 'M-BR2', type: 'OUT_UNASSIGNED', unresolved: true, branch_uid: 'BR-2', at: 200 },
    ];
    const db = createMockDb(data);

    const res = await listUnassigned({ ...baseCtx, db, scope: ['BR-1'] }, { status: 'open', month: null });
    expect(res.rows).toHaveLength(1);
    expect(res.rows[0].movement_id).toBe('M-HQ');
  });

  it('영업 조회 권한이 없는 경우 client_id 제거 및 client_name 마스킹', async () => {
    const data = [
      {
        id: 'M1',
        type: 'OUT_UNASSIGNED',
        unresolved: true,
        client_id: 'CLI-12345678',
        client_name: '대한상사',
        at: 100,
      },
    ];
    const db = createMockDb(data);

    const res = await listUnassigned({ ...baseCtx, db, canViewSales: false }, { status: 'open', month: null });
    expect(res.rows[0].client_id).toBeUndefined();
    expect(res.rows[0].client_name).toContain('거래처 ●●●');
  });

  it('다른 회사 데이터는 조회되지 않음', async () => {
    const data = [{ id: 'M1', type: 'OUT_UNASSIGNED', unresolved: true, at: 100 }];
    const db = createMockDb(data, 'CC-OTHER');

    const res = await listUnassigned({ ...baseCtx, db, cc: 'CC-MY' }, { status: 'open', month: null });
    expect(res.rows).toHaveLength(0);
  });
});
