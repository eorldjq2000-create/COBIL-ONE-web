import { describe, it, expect, vi } from 'vitest';
import { extractMonthlyDemandsFromOrders } from './forecastRunService';
import { createMpsDraftsFromForecast } from './forecastMpsService';

describe('FCST-1 Services: forecastRunService & forecastMpsService', () => {
  it('수주 목록에서 취소 건 제외 및 월별 수요 집계', () => {
    const rawOrders = [
      {
        status: 'CONFIRMED',
        order_date: '2026-01-15',
        items: [{ item_id: 'A', item_name: '품목A', qty: 100 }],
      },
      {
        status: 'CONFIRMED',
        order_date: '2026-01-20',
        items: [{ item_id: 'A', item_name: '품목A', qty: 50 }],
      },
      {
        status: 'CANCELED', // 취소 건은 집계 제외
        order_date: '2026-01-25',
        items: [{ item_id: 'A', item_name: '품목A', qty: 500 }],
      },
      {
        status: 'CONFIRMED',
        order_date: '2026-02-10',
        items: [{ item_id: 'A', item_name: '품목A', qty: 200 }],
      },
    ];

    const result = extractMonthlyDemandsFromOrders(rawOrders);
    expect(result).toHaveLength(1);
    expect(result[0].itemId).toBe('A');
    expect(result[0].history).toEqual([
      { month: '2026-01', qty: 150 },
      { month: '2026-02', qty: 200 },
    ]);
  });

  it('MPS 초안 생성 시 상태는 반드시 DRAFT이며 자동 확정 0건', async () => {
    const setMock = vi.fn();
    const commitMock = vi.fn().mockResolvedValue(undefined);
    const mockBatch = {
      set: setMock,
      commit: commitMock,
    };
    const mockDb = {
      batch: vi.fn(() => mockBatch),
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn((id: string) => ({ id })),
          })),
        })),
      })),
    } as any;

    const items = [
      { itemId: 'BRACKET-A', itemName: '브래킷A', month: '2026-05', qty: 300 },
      { itemId: 'PROD-B', itemName: '제품B', month: '2026-05', qty: 150 },
    ];

    const res = await createMpsDraftsFromForecast(mockDb, 'COMP-1', items, 'uid-tester');
    expect(res.success).toBe(true);
    expect(res.count).toBe(2);
    expect(commitMock).toHaveBeenCalledTimes(1);

    // Verify written data has status: 'DRAFT'
    for (const call of setMock.mock.calls) {
      const writtenData = call[1];
      expect(writtenData.status).toBe('DRAFT');
      expect(writtenData.source).toBe('DEMAND_FORECAST');
      expect(writtenData.status).not.toBe('CONFIRMED');
    }
  });
});
