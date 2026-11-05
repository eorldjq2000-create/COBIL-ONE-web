import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Timestamp } from 'firebase-admin/firestore';
import { executeMonthlyCostRun, getKstMonthBounds } from './costRunService';
import { mockDbState, makeMockDb } from './costRunService.test';

describe('costRunService bounds & exclusions (Task 5 & 6)', () => {
  beforeEach(() => {
    for (const key of Object.keys(mockDbState)) delete mockDbState[key];
  });

  it('5. 원가 범위 쿼리: getKstMonthBounds 는 Timestamp 인스턴스를 반환하며 문자열이면 실패한다', () => {
    const { startKst, endKst } = getKstMonthBounds('2026-10');
    expect(startKst).toBeInstanceOf(Timestamp);
    expect(endKst).toBeInstanceOf(Timestamp);

    // 문자열 경계면 실패 단언
    expect(typeof (startKst as any)).not.toBe('string');
    expect(typeof (endKst as any)).not.toBe('string');
  });

  it('6. 범위 쿼리로 못 잡는 completed_at 없는 완료 지시는 MISSING_COMPLETED_AT 로 제외 및 DRAFT', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    // completed_at 필드가 전혀 없는 완료 지시
    mockDbState['Companies/COMP_A/ProductionOrders/PO-NO-DATE'] = {
      product_name: '브래킷A',
      quantity: 30,
      status: 'COMPLETED',
    };
    mockDbState['Companies/COMP_A/CostSettings/default'] = {
      labor_rate_per_hour: 25000, overhead_accounts: ['511'], allocation_base: 'LABOR_HOURS',
    };
    mockDbState['Companies/COMP_A/JournalEntries/JE-1'] = {
      date: '2026-10-20', lines: [{ account_code: '511', debit: 50000, credit: 0 }],
    };

    const run = await executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' });
    expect(run.status).toBe('DRAFT');
    const missingDateEx = (run as any).excluded.find((e: any) => e.order_id === 'PO-NO-DATE');
    expect(missingDateEx).toBeDefined();
    expect(missingDateEx.reason).toBe('MISSING_COMPLETED_AT');
  });

  it('6. 간접비 합계 0 이면 MISSING_OVERHEAD 로 제외하고 status DRAFT', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-1'] = {
      product_name: '브래킷A',
      quantity: 50,
      completed_at: Timestamp.fromDate(new Date('2026-10-15T09:00:00+09:00')),
      actual_material_cost: 154500,
      actual_hours: 2.1,
    };
    mockDbState['Companies/COMP_A/StandardCosts/SC-1'] = {
      item_name: '브래킷A', material_cost: 3000, labor_cost: 1000, overhead_cost: 500,
    };
    mockDbState['Companies/COMP_A/CostSettings/default'] = {
      labor_rate_per_hour: 25000, overhead_accounts: ['511'], allocation_base: 'LABOR_HOURS',
    };
    // 간접비 저널 없음 (합계 0)

    const run = await executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' });
    expect(run.status).toBe('DRAFT');
    expect(run.orders).toHaveLength(0);
    const overheadEx = (run as any).excluded.find((e: any) => e.reason === 'MISSING_OVERHEAD');
    expect(overheadEx).toBeDefined();
  });

  it('간접비 배분: 제외 지시를 포함한 총 수량으로 배분하여 남은 지시에 전가하지 않는다', async () => {
    const db = makeMockDb();
    mockDbState['Companies/COMP_A/AccountingLocks/2026-10'] = { locked: true };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-VALID'] = {
      product_name: '브래킷A', quantity: 50, completed_at: Timestamp.fromDate(new Date('2026-10-15T09:00:00+09:00')),
      actual_material_cost: 100000, actual_hours: 2.0,
    };
    mockDbState['Companies/COMP_A/ProductionOrders/PO-EXCLUDED'] = {
      product_name: '브래킷A', quantity: 50, completed_at: Timestamp.fromDate(new Date('2026-10-16T09:00:00+09:00')),
    };
    mockDbState['Companies/COMP_A/StandardCosts/SC-1'] = {
      item_name: '브래킷A', material_cost: 3000, labor_cost: 1000, overhead_cost: 500,
    };
    mockDbState['Companies/COMP_A/CostSettings/default'] = {
      labor_rate_per_hour: 25000, overhead_accounts: ['511'], allocation_base: 'LABOR_HOURS',
    };
    mockDbState['Companies/COMP_A/JournalEntries/JE-1'] = {
      date: '2026-10-20', lines: [{ account_code: '511', debit: 100000, credit: 0 }],
    };

    const run = await executeMonthlyCostRun(db, 'COMP_A', '2026-10', { uid: 'u1' });
    expect(run.orders).toHaveLength(1);
    expect(run.orders[0].actual_overhead_cost).toBe(50000);
    expect((run as any).excluded.length).toBeGreaterThan(0);
  });
});
