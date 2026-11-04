import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeMonthlyCostRun, MonthNotLockedError } from './costRunService';

describe('costRunService', () => {
  const mockDbState: Record<string, any> = {};

  const makeMockDb = () => {
    return {
      collection: (col: string) => ({
        doc: (id: string) => {
          const path = `${col}/${id}`;
          return {
            path,
            get: vi.fn(async () => {
              const data = mockDbState[path];
              return { exists: !!data, data: () => data };
            }),
            set: vi.fn(async (val: any) => {
              mockDbState[path] = val;
            }),
            collection: (subCol: string) => ({
              doc: (subId: string) => {
                const subPath = `${path}/${subCol}/${subId}`;
                return {
                  path: subPath,
                  get: vi.fn(async () => {
                    const data = mockDbState[subPath];
                    return { exists: !!data, data: () => data };
                  }),
                  set: vi.fn(async (val: any) => {
                    mockDbState[subPath] = val;
                  }),
                };
              },
              get: vi.fn(async () => {
                const prefix = `${path}/${subCol}/`;
                const docs = Object.keys(mockDbState)
                  .filter((k) => k.startsWith(prefix))
                  .map((k) => ({ id: k.replace(prefix, ''), data: () => mockDbState[k] }));
                return { docs };
              }),
              where: () => ({
                where: () => ({
                  get: vi.fn(async () => ({ docs: [] })),
                }),
              }),
            }),
          };
        },
      }),
    } as any;
  };

  beforeEach(() => {
    for (const key of Object.keys(mockDbState)) {
      delete mockDbState[key];
    }
  });

  it('회계 월 마감이 되지 않은 경우 MonthNotLockedError를 던진다', async () => {
    const db = makeMockDb();
    // AccountingLocks/2026-10 미존재
    await expect(
      executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' })
    ).rejects.toThrowError(MonthNotLockedError);
  });

  it('회계 월 마감 잠금 상태이면 실제원가 및 차이분석 스냅샷을 생성한다', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-1'] = { product_name: '브래킷A', quantity: 50 };
    mockDbState['Companies/COMP_A/CostSettings/default'] = {
      labor_rate_per_hour: 25000,
      overhead_accounts: ['511'],
      allocation_base: 'LABOR_HOURS',
      overhead_rate_per_hour: 5000,
    };

    const run = await executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' });

    expect(run.status).toBe('CONFIRMED');
    expect(run.month).toBe('2026-10');
    expect(run.orders).toHaveLength(1);
    expect(run.input_hash).toHaveLength(64);
    expect(mockDbState['Companies/COMP_A/CostRuns/2026-10']).toBeDefined();
  });

  it('이미 확정된 스냅샷이 존재하면 기존 불변 스냅샷을 반환한다', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    mockDbState['Companies/COMP_A/CostRuns/2026-10'] = {
      run_id: '2026-10',
      month: '2026-10',
      status: 'CONFIRMED',
      input_hash: 'existing_hash_123',
      total_variance: 5000,
      orders: [],
    };

    const run = await executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' });
    expect(run.input_hash).toBe('existing_hash_123');
  });
});
