import { describe, it, expect } from 'vitest';
import { summarizeSampleMetrics } from '@/lib/sales/samples/costs';
import { SampleRequest } from '@/lib/sales/samples/types';

describe('Sample UI Components Logic & State', () => {
  it('summarizeSampleMetrics correctly aggregates counts for stats cards', () => {
    const mockList: SampleRequest[] = [
      {
        id: 's1',
        sample_no: 'SP-001',
        company_code: 'COMP_A',
        client_id: 'C1',
        client_name: '고객1',
        status: 'REQUESTED',
        request_date: '2026-11-01',
        items: [{ item_id: 'i1', item_name: '품목1', qty: 3, unit_cost: 2000 }],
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
        sample_no: 'SP-002',
        company_code: 'COMP_A',
        client_id: 'C2',
        client_name: '고객2',
        status: 'SHIPPED',
        due_date: '2026-11-05',
        request_date: '2026-11-01',
        items: [{ item_id: 'i2', item_name: '품목2', qty: 1, unit_cost: 4000 }],
        history: [],
        stock_out_completed: true,
        created_at: '2026-11-01',
        created_by: 'u1',
        created_by_name: '테스터',
        updated_at: '2026-11-01',
        updated_by: 'u1',
      },
    ];

    const metrics = summarizeSampleMetrics(mockList, new Date('2026-11-10T00:00:00Z'));
    expect(metrics.totalCount).toBe(2);
    expect(metrics.requestedCount).toBe(1);
    expect(metrics.shippedCount).toBe(1);
    expect(metrics.overdueCount).toBe(1);
    expect(metrics.totalCost).toBe(10000);
  });
});
