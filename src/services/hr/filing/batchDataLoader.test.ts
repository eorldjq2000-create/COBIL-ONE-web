import { describe, expect, it } from 'vitest';
import { loadBatchSources } from './batchDataLoader';
import { COMWEL_ACQ_2026 } from '@/lib/hr/filing/forms/COMWEL_ACQ_2026';
import { COMWEL_WAGE_TOTAL_2026 } from '@/lib/hr/filing/forms/COMWEL_WAGE_TOTAL_2026';
import { COMWEL_DAILY_WORK_2026 } from '@/lib/hr/filing/forms/COMWEL_DAILY_WORK_2026';
import { NTS_WITHHOLDING_2026 } from '@/lib/hr/filing/forms/NTS_WITHHOLDING_2026';

function createMockDb(store: Map<string, any>) {
  return {
    collection: (col: string) => ({
      doc: (id: string) => ({
        id,
        path: `${col}/${id}`,
        get: async () => ({
          exists: store.has(`${col}/${id}`),
          id,
          ref: { path: `${col}/${id}` },
          updateTime: { toMillis: () => 1700000000000 },
          data: () => store.get(`${col}/${id}`),
        }),
        collection: (sub: string) => ({
          doc: (subId: string) => ({
            id: subId,
            path: `${col}/${id}/${sub}/${subId}`,
            get: async () => ({
              exists: store.has(`${col}/${id}/${sub}/${subId}`),
              id: subId,
              ref: { path: `${col}/${id}/${sub}/${subId}` },
              updateTime: { toMillis: () => 1700000000000 },
              data: () => store.get(`${col}/${id}/${sub}/${subId}`),
            }),
          }),
          where: () => ({
            where: () => ({
              get: async () => {
                const docs: any[] = [];
                for (const [p, val] of store.entries()) {
                  if (p.startsWith(`${col}/${id}/${sub}/`)) {
                    docs.push({
                      id: p.split('/').pop()!,
                      ref: { path: p },
                      updateTime: { toMillis: () => 1700000000000 },
                      data: () => val,
                    });
                  }
                }
                return { docs };
              },
            }),
          }),
        }),
      }),
    }),
    getAll: async (...refs: any[]) =>
      refs.map((r) => ({
        exists: store.has(r.path),
        id: r.id,
        ref: { path: r.path },
        updateTime: { toMillis: () => 1700000000000 },
        data: () => store.get(r.path),
      })),
  } as any;
}

describe('batchDataLoader', () => {
  const cc = 'TEST_CO';

  it('1. ACQ 서식: 이벤트, 4대보험 상태, 사업장 프로필 및 지문 수집', async () => {
    const store = new Map<string, any>([
      [`Companies/${cc}/InsuranceEvents/ev1`, { uid: 'u1', employee_name: '홍길동', event_date: '2026-03-01' }],
      [`Companies/${cc}/InsuranceStatuses/u1`, { uid: 'u1', employee_name: '홍길동', work_type: 'REGULAR' }],
      [`Companies/${cc}/HrFilingProfile/main`, { business_reg_no: '123-45-67890', insurance_site_no: '12345678901', employer_name: '김대표' }],
    ]);
    const db = createMockDb(store);
    const batch = { lines: [{ uid: 'u1', event_id: 'ev1' }] };

    const res = await loadBatchSources(db, cc, batch, COMWEL_ACQ_2026);
    expect(res.events).toHaveLength(1);
    expect(res.statuses).toHaveLength(1);
    expect(res.profile?.employer_name).toBe('김대표');
    expect(res.fingerprints).toHaveLength(3);
    expect(res.fingerprints.map((f) => f.path)).toContain(`Companies/${cc}/InsuranceEvents/ev1`);
    expect(res.fingerprints.map((f) => f.path)).toContain(`Companies/${cc}/InsuranceStatuses/u1`);
    expect(res.fingerprints.map((f) => f.path)).toContain(`Companies/${cc}/HrFilingProfile/main`);
  });

  it('2. WAGE_TOTAL 서식: 연간 급여 집계 및 지문 수집', async () => {
    const store = new Map<string, any>([
      [`Companies/${cc}/Payrolls/p1`, { employee_uid: 'u1', employee_name: '이순신', month: '2026-05', gross_salary: 3000000, non_taxable_amount: 100000 }],
    ]);
    const db = createMockDb(store);
    const batch = { period: '2026', lines: [{ uid: 'u1' }] };

    const res = await loadBatchSources(db, cc, batch, COMWEL_WAGE_TOTAL_2026);
    expect(res.aggregates).toBeDefined();
    expect(res.aggregates?.[0]?.uid).toBe('u1');
    expect(res.fingerprints).toHaveLength(1);
    expect(res.fingerprints[0].path).toBe(`Companies/${cc}/Payrolls/p1`);
  });

  it('3. DAILY_WORK 서식: 보충 입력 기반 근로자 목록 (지문 빈 배열)', async () => {
    const db = createMockDb(new Map());
    const batch = { period: '2026-05', lines: [{ uid: 'd1', employee_name: '일용직1' }] };

    const res = await loadBatchSources(db, cc, batch, COMWEL_DAILY_WORK_2026);
    expect(res.workers).toHaveLength(1);
    expect(res.workers?.[0].employee_name).toBe('일용직1');
    expect(res.fingerprints).toHaveLength(0);
  });

  it('4. WITHHOLDING_STATEMENT 서식: CONFIRMED 연말정산 문서 로드 및 지문 수집', async () => {
    const store = new Map<string, any>([
      [`Companies/${cc}/YearEndSettlements/2026_u1`, { uid: 'u1', state: 'CONFIRMED', annual: { gross: 50000000 } }],
      [`Companies/${cc}/YearEndSettlements/2026_u2`, { uid: 'u2', state: 'DRAFT', annual: { gross: 30000000 } }],
    ]);
    const db = createMockDb(store);
    const batch = { period: '2026', lines: [{ uid: 'u1' }, { uid: 'u2' }] };

    const res = await loadBatchSources(db, cc, batch, NTS_WITHHOLDING_2026);
    expect(res.settlements).toHaveLength(1);
    expect(res.settlements?.[0].uid).toBe('u1');
    expect(res.fingerprints).toHaveLength(2);
  });
});
