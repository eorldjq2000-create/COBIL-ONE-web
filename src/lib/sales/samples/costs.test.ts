import { describe, it, expect } from 'vitest';
import { calculateSampleTotalCost, summarizeSampleMetrics } from './costs';
import { SampleRequest } from './types';

describe('Sample Costs & Metrics Calculations', () => {
  it('calculateSampleTotalCost: 품목별 수량 * 단가 합계를 계산한다', () => {
    const items = [
      { qty: 2, unit_cost: 10000 },
      { qty: 5, unit_cost: 3000 },
    ];
    expect(calculateSampleTotalCost(items)).toBe(35000);
  });

  it('calculateSampleTotalCost: 단가 누락 시 0원으로 계산한다', () => {
    const items = [
      { qty: 2 },
      { qty: 3, unit_cost: 5000 },
    ];
    expect(calculateSampleTotalCost(items)).toBe(15000);
  });

  it('summarizeSampleMetrics: 상태별 건수와 채택률을 올바르게 집계한다', () => {
    const samples: SampleRequest[] = [
      {
        id: 's1',
        sample_no: 'SP-01',
        company_code: 'COMP_A',
        client_id: 'C1',
        client_name: '고객1',
        items: [{ item_id: 'i1', item_name: '품목1', qty: 2, unit_cost: 1000 }],
        status: 'REQUESTED',
        request_date: '2026-11-01',
        history: [],
        stock_out_completed: false,
        created_at: '2026-11-01',
        created_by: 'u1',
        created_by_name: '테스터',
        updated_at: '2026-11-01',
        updated_by: 'u1',
      },
      {
        id: 's2',
        sample_no: 'SP-02',
        company_code: 'COMP_A',
        client_id: 'C2',
        client_name: '고객2',
        items: [{ item_id: 'i2', item_name: '품목2', qty: 1, unit_cost: 5000 }],
        status: 'SHIPPED',
        due_date: '2026-11-05',
        request_date: '2026-11-01',
        history: [],
        stock_out_completed: true,
        created_at: '2026-11-01',
        created_by: 'u1',
        created_by_name: '테스터',
        updated_at: '2026-11-01',
        updated_by: 'u1',
      },
      {
        id: 's3',
        sample_no: 'SP-03',
        company_code: 'COMP_A',
        client_id: 'C3',
        client_name: '고객3',
        items: [{ item_id: 'i3', item_name: '품목3', qty: 1, unit_cost: 3000 }],
        status: 'CLOSED',
        result: 'ACCEPTED',
        request_date: '2026-11-01',
        history: [],
        stock_out_completed: true,
        created_at: '2026-11-01',
        created_by: 'u1',
        created_by_name: '테스터',
        updated_at: '2026-11-01',
        updated_by: 'u1',
      },
    ];

    const refDate = new Date('2026-11-10T00:00:00Z');
    const summary = summarizeSampleMetrics(samples, refDate);

    expect(summary.totalCount).toBe(3);
    expect(summary.requestedCount).toBe(1);
    expect(summary.shippedCount).toBe(1);
    expect(summary.closedCount).toBe(1);
    expect(summary.overdueCount).toBe(1); // s2의 due_date는 11-05이고 refDate는 11-10
    expect(summary.acceptedCount).toBe(1);
    expect(summary.acceptanceRate).toBe(100);
    expect(summary.totalCost).toBe(10000); // 2000 + 5000 + 3000
  });
});
