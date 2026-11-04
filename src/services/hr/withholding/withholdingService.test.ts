import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getWithholdingData, finalizeWithholdingReport } from './withholdingService';

vi.mock('@/lib/audit/wormLogger', () => ({
  logWORMEvent: vi.fn().mockResolvedValue({ success: true }),
}));

describe('withholdingService unit tests', () => {
  let mockDb: any;
  let store: Record<string, any>;

  function makeDoc(fullPath: string) {
    const id = fullPath.split('/').pop() || 'auto';
    return {
      id,
      path: fullPath,
      get: vi.fn(async () => ({
        exists: !!store[fullPath],
        data: () => store[fullPath],
      })),
      set: vi.fn(async (data: any) => {
        store[fullPath] = { ...data };
      }),
      collection: (sub: string) => makeCollection(`${fullPath}/${sub}`),
    };
  }

  function makeCollection(colPath: string) {
    return {
      path: colPath,
      doc: (docId?: string) => makeDoc(`${colPath}/${docId || 'auto-id'}`),
      where: (field: string, op: string, val: any) => ({
        get: vi.fn(async () => {
          const docs = Object.entries(store)
            .filter(([k, d]) => k.startsWith(`${colPath}/`) && (field === 'month' ? d.month === val : true))
            .map(([k, d]) => ({ id: k.split('/').pop(), data: () => d }));
          return { docs };
        }),
      }),
    };
  }

  beforeEach(() => {
    store = {};
    mockDb = {
      collection: (name: string) => makeCollection(name),
    };
  });

  it('미확정 급여가 존재할 경우 unconfirmed_payrolls에 목록이 포함되고 확정 시도가 거절(409)된다', async () => {
    // 1건 확정, 1건 미확정
    store['Companies/COMP_A/Payrolls/pay-1'] = {
      month: '2026-10',
      employee_name: '홍길동',
      status: 'PAID',
      gross_amount: 3000000,
      income_tax: 90000,
      local_tax: 9000,
    };
    store['Companies/COMP_A/Payrolls/pay-2'] = {
      month: '2026-10',
      employee_name: '김미확',
      status: 'PENDING',
      gross_amount: 2500000,
      income_tax: 60000,
      local_tax: 6000,
    };

    const data = await getWithholdingData(mockDb, 'COMP_A', '2026-10');
    expect(data.unconfirmed_payrolls.length).toBe(1);
    expect(data.unconfirmed_payrolls[0].employee_name).toBe('김미확');
    expect(data.live_summary.total.people).toBe(1); // 미확정은 집계에서 제외

    await expect(
      finalizeWithholdingReport(mockDb, 'COMP_A', '2026-10', { uid: 'admin-1', name: '관리자' })
    ).rejects.toThrow('지급 확정되지 않은 급여');
  });

  it('모든 급여가 확정되어 있으면 스냅샷 확정이 성공하고 차이가 0으로 표시된다', async () => {
    store['Companies/COMP_A/Payrolls/pay-1'] = {
      month: '2026-10',
      employee_name: '홍길동',
      status: 'CONFIRMED',
      gross_amount: 4000000,
      income_tax: 150000,
      local_tax: 15000,
    };

    const snapshot = await finalizeWithholdingReport(
      mockDb,
      'COMP_A',
      '2026-10',
      { uid: 'admin-1', name: '관리자' }
    );
    expect(snapshot.status).toBe('CONFIRMED');
    expect(snapshot.total.total_paid).toBe(4000000);

    const afterData = await getWithholdingData(mockDb, 'COMP_A', '2026-10');
    expect(afterData.is_confirmed).toBe(true);
    expect(afterData.diff?.has_diff).toBe(false);

    // 이후 급여 수정이 발생했을 때
    store['Companies/COMP_A/Payrolls/pay-extra'] = {
      month: '2026-10',
      employee_name: '이추가',
      status: 'PAID',
      gross_amount: 2000000,
      income_tax: 50000,
      local_tax: 5000,
    };

    const rechecked = await getWithholdingData(mockDb, 'COMP_A', '2026-10');
    expect(rechecked.diff?.has_diff).toBe(true);
    expect(rechecked.diff?.diff_total_paid).toBe(2000000);
  });
});
