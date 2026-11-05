import { beforeEach, describe, expect, it, vi } from 'vitest';
import { executeMonthlyCostRun, MonthNotLockedError } from './costRunService';

describe('costRunService', () => {
  const mockDbState: Record<string, any> = {};

  const makeMockDb = () => {
    const queryCollection = (prefix: string, filters: Array<[string, string, any]> = []) => ({
      where: (field: string, op: string, val: any) =>
        queryCollection(prefix, [...filters, [field, op, val]]),
      get: vi.fn(async () => {
        let docs = Object.keys(mockDbState)
          .filter((k) => k.startsWith(prefix))
          .map((k) => ({ id: k.replace(prefix, ''), data: () => mockDbState[k] }));
        for (const [field, op, val] of filters) {
          docs = docs.filter((d) => {
            const data = d.data();
            const fieldVal = data[field];
            if (fieldVal === undefined) return false;
            if (op === '>=') return fieldVal >= val;
            if (op === '<=') return fieldVal <= val;
            if (op === '<') return fieldVal < val;
            if (op === '>') return fieldVal > val;
            if (op === '==') return fieldVal === val;
            return true;
          });
        }
        return { docs };
      }),
    });

    return {
      collection: (col: string) => ({
        doc: (id: string) => {
          const path = `${col}/${id}`;
          return {
            path,
            get: vi.fn(async () => ({ exists: !!mockDbState[path], data: () => mockDbState[path] })),
            set: vi.fn(async (val: any) => { mockDbState[path] = val; }),
            collection: (subCol: string) => {
              const subPrefix = `${path}/${subCol}/`;
              return {
                doc: (subId: string) => {
                  const subPath = `${path}/${subCol}/${subId}`;
                  return {
                    path: subPath,
                    get: vi.fn(async () => ({ exists: !!mockDbState[subPath], data: () => mockDbState[subPath] })),
                    set: vi.fn(async (val: any) => { mockDbState[subPath] = val; }),
                  };
                },
                ...queryCollection(subPrefix),
              };
            },
          };
        },
      }),
    } as any;
  };

  beforeEach(() => {
    for (const key of Object.keys(mockDbState)) delete mockDbState[key];
  });

  it('회계 월 마감이 되지 않은 경우 MonthNotLockedError를 던진다', async () => {
    const db = makeMockDb();
    await expect(executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' })).rejects.toThrowError(MonthNotLockedError);
  });

  it('표준원가와 실제 실적이 모두 있는 경우 실제원가 계산, CONFIRMED 저장 및 input_hash 단언 복원', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-1'] = {
      product_name: '브래킷A',
      quantity: 50,
      completed_at: '2026-10-15T09:00:00+09:00',
      actual_material_cost: 154500,
      actual_hours: 2.1,
    };
    mockDbState['Companies/COMP_A/StandardCosts/SC-1'] = {
      item_name: '브래킷A',
      material_cost: 3000,
      labor_cost: 1000,
      overhead_cost: 500,
      materials: [{ name: '철판', qty: 1, unit_cost: 3000, total_cost: 3000 }],
      routings: [{ station_name: '가공', standard_hours: 0.04, labor_rate: 25000, labor_cost: 1000, overhead_rate: 12500, overhead_cost: 500 }],
    };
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
    expect(run.orders[0].actual_material_cost).toBe(154500);
    expect(run.orders[0].actual_labor_cost).toBe(52500);
    expect((run as any).excluded).toHaveLength(0);

    // 삭제된 저장 문서 및 input_hash 단언 복원
    expect(run.input_hash).toHaveLength(64);
    expect(mockDbState['Companies/COMP_A/CostRuns/2026-10']).toBeDefined();
    expect(mockDbState['Companies/COMP_A/CostRuns/2026-10'].status).toBe('CONFIRMED');
    expect(mockDbState['Companies/COMP_A/CostRuns/2026-10'].input_hash).toBe(run.input_hash);
  });

  it('표준원가 없음: 스냅샷 excluded 기록, 금액 제외 및 status DRAFT', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-1'] = {
      product_name: '미등록제품',
      quantity: 10,
      completed_at: '2026-10-10T10:00:00+09:00',
      actual_material_cost: 50000,
      actual_hours: 1.0,
    };
    mockDbState['Companies/COMP_A/CostSettings/default'] = {
      labor_rate_per_hour: 25000,
      overhead_accounts: [],
      allocation_base: 'LABOR_HOURS',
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
      product_name: '브래킷A',
      quantity: 20,
      completed_at: '2026-10-20T11:00:00+09:00',
    };
    mockDbState['Companies/COMP_A/StandardCosts/SC-1'] = {
      item_name: '브래킷A',
      material_cost: 3000,
      labor_cost: 1000,
      overhead_cost: 500,
    };
    mockDbState['Companies/COMP_A/CostSettings/default'] = {
      labor_rate_per_hour: 25000,
      overhead_accounts: [],
      allocation_base: 'LABOR_HOURS',
    };

    const run = await executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' });
    expect(run.status).toBe('DRAFT');
    expect(run.orders).toHaveLength(0);
    expect((run as any).excluded[0].reason).toBe('MISSING_ACTUAL_DATA');
  });

  it('임률이 없는 경우 excluded 및 MISSING_LABOR_RATE 기록', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-1'] = {
      product_name: '브래킷A',
      quantity: 10,
      completed_at: '2026-10-15T09:00:00+09:00',
      actual_material_cost: 10000,
      actual_hours: 1.0,
      actual_labor_rate: 0, // 임률 0
    };
    mockDbState['Companies/COMP_A/StandardCosts/SC-1'] = {
      item_name: '브래킷A',
      material_cost: 3000,
      labor_cost: 1000,
      overhead_cost: 500,
    };
    mockDbState['Companies/COMP_A/CostSettings/default'] = {
      labor_rate_per_hour: 0, // 기본 임률도 0
      overhead_accounts: [],
      allocation_base: 'LABOR_HOURS',
    };

    const run = await executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' });
    expect(run.status).toBe('DRAFT');
    expect((run as any).excluded[0].reason).toBe('MISSING_LABOR_RATE');
  });

  it('간접비 배분: 제외 지시를 포함한 총 수량으로 배분하여 남은 지시에 전가하지 않는다', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };

    // PO-VALID: 수량 50 (유효)
    mockDbState['Companies/COMP_A/ProductionOrders/PO-VALID'] = {
      product_name: '브래킷A',
      quantity: 50,
      completed_at: '2026-10-15T09:00:00+09:00',
      actual_material_cost: 100000,
      actual_hours: 2.0,
    };
    // PO-EXCLUDED: 수량 50 (실적 미입력으로 제외) -> 총 생산 수량은 100
    mockDbState['Companies/COMP_A/ProductionOrders/PO-EXCLUDED'] = {
      product_name: '브래킷A',
      quantity: 50,
      completed_at: '2026-10-16T09:00:00+09:00',
    };

    mockDbState['Companies/COMP_A/StandardCosts/SC-1'] = {
      item_name: '브래킷A',
      material_cost: 3000,
      labor_cost: 1000,
      overhead_cost: 500,
    };
    mockDbState['Companies/COMP_A/CostSettings/default'] = {
      labor_rate_per_hour: 25000,
      overhead_accounts: ['511'],
      allocation_base: 'LABOR_HOURS',
    };
    // 10월 간접비 저널 100,000원
    mockDbState['Companies/COMP_A/JournalEntries/JE-1'] = {
      date: '2026-10-20',
      lines: [{ account_code: '511', debit: 100000, credit: 0 }],
    };

    const run = await executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' });
    expect(run.orders).toHaveLength(1);
    // 총 100,000원 중 50/100 = 50,000원만 PO-VALID에 배분되어야 함 (100,000원 전가 금지!)
    expect(run.orders[0].actual_overhead_cost).toBe(50000);
    expect((run as any).excluded).toHaveLength(1);
  });

  it('저널 조회 실패 시 throw (0원 확정 금지)', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-1'] = {
      product_name: '브래킷A',
      quantity: 50,
      completed_at: '2026-10-15T09:00:00+09:00',
      actual_material_cost: 154500,
      actual_hours: 2.1,
    };

    // JournalEntries 조회 시도 시 에러 throw하도록 mock 주입
    const originalCollection = db.collection;
    db.collection = (c: string) => {
      const res = originalCollection(c);
      if (c === 'Companies') {
        const origDoc = res.doc;
        res.doc = (docId: string) => {
          const docRes = origDoc(docId);
          const origSubCol = docRes.collection;
          docRes.collection = (subC: string) => {
            if (subC === 'JournalEntries') {
              return {
                where: () => ({
                  where: () => ({
                    get: vi.fn().mockRejectedValue(new Error('Journal DB connection failed')),
                  }),
                }),
              };
            }
            return origSubCol(subC);
          };
          return docRes;
        };
      }
      return res;
    };

    await expect(executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' })).rejects.toThrow(
      'Journal DB connection failed'
    );
  });

  it('다른 달 지시는 범위 쿼리에서 제외되고, 수량 0 지시는 excluded 기록', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-SEP'] = {
      product_name: '브래킷A',
      quantity: 50,
      completed_at: '2026-09-15T09:00:00+09:00', // 9월 지시
      actual_material_cost: 100000,
      actual_hours: 1.0,
    };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-ZERO'] = {
      product_name: '브래킷A',
      quantity: 0,
      completed_at: '2026-10-05T09:00:00+09:00', // 10월 수량 0
    };
    mockDbState['Companies/COMP_A/StandardCosts/SC-1'] = {
      item_name: '브래킷A',
      material_cost: 3000,
      labor_cost: 1000,
      overhead_cost: 500,
    };
    mockDbState['Companies/COMP_A/CostSettings/default'] = {
      labor_rate_per_hour: 25000,
      overhead_accounts: [],
      allocation_base: 'LABOR_HOURS',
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
