import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeMonthlyCostRun, MonthNotLockedError } from './costRunService';

describe('costRunService', () => {
  const mockDbState: Record<string, any> = {};

  const makeMockDb = () => ({
    collection: (col: string) => ({
      doc: (id: string) => {
        const path = `${col}/${id}`;
        return {
          path,
          get: vi.fn(async () => ({ exists: !!mockDbState[path], data: () => mockDbState[path] })),
          set: vi.fn(async (val: any) => { mockDbState[path] = val; }),
          collection: (subCol: string) => ({
            doc: (subId: string) => {
              const subPath = `${path}/${subCol}/${subId}`;
              return {
                path: subPath,
                get: vi.fn(async () => ({ exists: !!mockDbState[subPath], data: () => mockDbState[subPath] })),
                set: vi.fn(async (val: any) => { mockDbState[subPath] = val; }),
              };
            },
            get: vi.fn(async () => {
              const prefix = `${path}/${subCol}/`;
              const docs = Object.keys(mockDbState)
                .filter((k) => k.startsWith(prefix))
                .map((k) => ({ id: k.replace(prefix, ''), data: () => mockDbState[k] }));
              return { docs };
            }),
            where: () => ({ where: () => ({ get: vi.fn(async () => ({ docs: [] })) }) }),
          }),
        };
      },
    }),
  } as any);

  beforeEach(() => {
    for (const key of Object.keys(mockDbState)) delete mockDbState[key];
  });

  it('회계 월 마감이 되지 않은 경우 MonthNotLockedError를 던진다', async () => {
    const db = makeMockDb();
    await expect(executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' })).rejects.toThrowError(MonthNotLockedError);
  });

  it('표준원가와 실제 실적이 모두 있는 경우 실제원가 계산 및 CONFIRMED 저장', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-1'] = {
      product_name: '브래킷A', quantity: 50, due_date: '2026-10-15', actual_material_cost: 154500, actual_hours: 2.1,
    };
    mockDbState['Companies/COMP_A/StandardCosts/SC-1'] = {
      item_name: '브래킷A', material_cost: 3000, labor_cost: 1000, overhead_cost: 500,
      materials: [{ name: '철판', qty: 1, unit_cost: 3000, total_cost: 3000 }],
      routings: [{ station_name: '가공', standard_hours: 0.04, labor_rate: 25000, labor_cost: 1000, overhead_rate: 12500, overhead_cost: 500 }],
    };
    mockDbState['Companies/COMP_A/CostSettings/default'] = {
      labor_rate_per_hour: 25000, overhead_accounts: ['511'], allocation_base: 'LABOR_HOURS', overhead_rate_per_hour: 5000,
    };

    const run = await executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' });
    expect(run.status).toBe('CONFIRMED');
    expect(run.month).toBe('2026-10');
    expect(run.orders).toHaveLength(1);
    expect(run.orders[0].actual_material_cost).toBe(154500);
    expect(run.orders[0].actual_labor_cost).toBe(52500);
    expect((run as any).excluded).toHaveLength(0);
  });

  it('표준원가 없음: 스냅샷 excluded 기록, 금액 제외 및 status DRAFT', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-1'] = {
      product_name: '미등록제품', quantity: 10, due_date: '2026-10-10', actual_material_cost: 50000, actual_hours: 1.0,
    };
    mockDbState['Companies/COMP_A/CostSettings/default'] = {
      labor_rate_per_hour: 25000, overhead_accounts: [], allocation_base: 'LABOR_HOURS',
    };

    const run = await executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' });
    expect(run.status).toBe('DRAFT');
    expect(run.orders).toHaveLength(0);
    expect((run as any).excluded).toHaveLength(1);
    expect((run as any).excluded[0].reason).toBe('MISSING_STANDARD_COST');
    expect(run.total_standard_cost).toBe(0);
  });

  it('실적 데이터 없음: 스냅샷 excluded 기록, 금액 제외 및 status DRAFT', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-1'] = {
      product_name: '브래킷A', quantity: 20, due_date: '2026-10-20',
    };
    mockDbState['Companies/COMP_A/StandardCosts/SC-1'] = {
      item_name: '브래킷A', material_cost: 3000, labor_cost: 1000, overhead_cost: 500,
    };
    mockDbState['Companies/COMP_A/CostSettings/default'] = {
      labor_rate_per_hour: 25000, overhead_accounts: [], allocation_base: 'LABOR_HOURS',
    };

    const run = await executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' });
    expect(run.status).toBe('DRAFT');
    expect(run.orders).toHaveLength(0);
    expect((run as any).excluded[0].reason).toBe('MISSING_ACTUAL_DATA');
  });

  it('다른 달 지시는 해당 월 계산에서 제외되고, 수량 0 지시는 excluded 기록', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-SEP'] = {
      product_name: '브래킷A', quantity: 50, due_date: '2026-09-15', actual_material_cost: 100000, actual_hours: 1.0,
    };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-ZERO'] = {
      product_name: '브래킷A', quantity: 0, due_date: '2026-10-05',
    };
    mockDbState['Companies/COMP_A/StandardCosts/SC-1'] = {
      item_name: '브래킷A', material_cost: 3000, labor_cost: 1000, overhead_cost: 500,
    };
    mockDbState['Companies/COMP_A/CostSettings/default'] = {
      labor_rate_per_hour: 25000, overhead_accounts: [], allocation_base: 'LABOR_HOURS',
    };

    const run = await executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' });
    expect(run.orders).toHaveLength(0);
    const excludedIds = (run as any).excluded.map((e: any) => e.order_id);
    expect(excludedIds).toContain('PO-ZERO');
    expect(excludedIds).not.toContain('PO-SEP');
  });

  it('이미 확정된 스냅샷이 존재하면 기존 불변 스냅샷을 반환한다', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    mockDbState['Companies/COMP_A/CostRuns/2026-10'] = {
      run_id: '2026-10', month: '2026-10', status: 'CONFIRMED', input_hash: 'existing_hash_123', total_variance: 5000, orders: [],
    };

    const run = await executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' });
    expect(run.input_hash).toBe('existing_hash_123');
  });
});
