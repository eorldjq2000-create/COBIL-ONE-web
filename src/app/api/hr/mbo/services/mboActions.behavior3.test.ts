import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createEvaluationPeriod } from './mboPeriodActions';
import { getMboPeriods } from './mboQueryActions';

describe('HR MBO Period Actions Behavior 3 — Deterministic IDs & Resumption', () => {
  let periodsStore: Map<string, any>;
  let evaluationsStore: Map<string, any>;
  let usersStore: Map<string, any>;
  let deptsStore: Map<string, any>;
  let batchCommitCount: number;
  let failAtCommit: number;

  const makePeriodDoc = (id?: string) => {
    const docId = id || `period_${periodsStore.size + 1}`;
    return {
      id: docId,
      type: 'period',
      get: async () => ({ id: docId, exists: periodsStore.has(docId), data: () => periodsStore.get(docId) }),
      set: async (d: any) => periodsStore.set(docId, d),
      update: async (d: any) => periodsStore.set(docId, { ...(periodsStore.get(docId) || {}), ...d }),
    };
  };

  const makePeriodQuery = (filters: Array<{ f: string; v: any }>) => ({
    where: (f2: string, _op2: string, v2: any) => makePeriodQuery([...filters, { f: f2, v: v2 }]),
    get: async () => {
      const docs: any[] = [];
      periodsStore.forEach((d, id) => {
        if (filters.every((flt) => d[flt.f] === flt.v)) docs.push({ id, exists: true, data: () => d });
      });
      return { empty: docs.length === 0, docs };
    },
  });

  const mockCompanyRef = {
    collection: (col: string) => {
      if (col === 'MboEvaluationPeriods') {
        return {
          doc: (id?: string) => makePeriodDoc(id),
          where: (f: string, _op: string, v: any) => makePeriodQuery([{ f, v }]),
          get: async () => ({ docs: Array.from(periodsStore.entries()).map(([id, d]) => ({ id, data: () => d })) }),
        };
      }
      if (col === 'Departments') {
        return { get: async () => ({ docs: Array.from(deptsStore.entries()).map(([id, d]) => ({ id, data: () => d })) }) };
      }
      if (col === 'MboEvaluations') {
        return { doc: (id?: string) => ({ id: id || `eval_${evaluationsStore.size + 1}`, type: 'eval' }) };
      }
      throw new Error(`Unexpected col: ${col}`);
    },
  };

  const mockDb = {
    collection: (col: string) => {
      if (col === 'Users') {
        return {
          where: (f: string, _op: string, val: any) => ({
            get: async () => ({
              docs: Array.from(usersStore.entries()).filter(([, u]) => u[f] === val).map(([id, u]) => ({ id, data: () => u })),
            }),
          }),
        };
      }
      throw new Error(`Unexpected col: ${col}`);
    },
    batch: () => {
      const ops: any[] = [];
      return {
        set: (ref: any, data: any) => ops.push({ ref, data }),
        commit: async () => {
          batchCommitCount++;
          if (batchCommitCount === failAtCommit) throw new Error(`Batch fail #${batchCommitCount}`);
          ops.forEach((op) => (op.ref.type === 'period' ? periodsStore : evaluationsStore).set(op.ref.id, op.data));
        },
      };
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    periodsStore = new Map();
    evaluationsStore = new Map();
    batchCommitCount = 0;
    failAtCommit = -1;
    deptsStore = new Map([
      ['dept_1', { dept_name: '개발팀', branch: '본사', head_uid: 'h1', executive_uid: 'e1' }],
      ['dept_2', { dept_name: '기획팀', branch: '본사', head_uid: 'h2', executive_uid: 'e1' }],
    ]);
    usersStore = new Map([
      ['u1', { company_code: 'COMP_A', user_name: '직원1', dept_ids: ['dept_1', 'dept_2'] }],
      ['u2', { company_code: 'COMP_A', email: 'u2@test.com', dept_id: 'dept_1' }],
    ]);
  });

  it('1. 평가 3건(<=499): 고정 periodId(p_ + 24자), status OPEN, commit 1회, 평가 doc ID 형식', async () => {
    const payload = { name: '2026-상반기', start_date: '2026-01-01', end_date: '2026-06-30' };
    const res = await createEvaluationPeriod(mockCompanyRef, mockDb, 'COMP_A', 'admin_1', payload);
    expect(res.success).toBe(true);
    expect(res.period_id.startsWith('p_')).toBe(true);
    expect(res.period_id.length).toBe(26);
    expect(batchCommitCount).toBe(1);
    expect(periodsStore.get(res.period_id).status).toBe('OPEN');
    expect(evaluationsStore.size).toBe(3);
    expect(evaluationsStore.has(`${res.period_id}_u1_dept_1`)).toBe(true);
    expect(evaluationsStore.has(`${res.period_id}_u1_dept_2`)).toBe(true);
    expect(evaluationsStore.has(`${res.period_id}_u2_dept_1`)).toBe(true);
  });

  it('2. 같은 입력 두 번째 호출 -> 409, 평가 문서 수 변화 0, commit 추가 0', async () => {
    const payload = { name: '2026-상반기', start_date: '2026-01-01', end_date: '2026-06-30' };
    await createEvaluationPeriod(mockCompanyRef, mockDb, 'COMP_A', 'admin_1', payload);
    expect(evaluationsStore.size).toBe(3);
    const r2 = await createEvaluationPeriod(mockCompanyRef, mockDb, 'COMP_A', 'admin_1', payload);
    expect(r2.status).toBe(409);
    expect(r2.error).toBe('같은 평가 기간이 이미 있습니다.');
    expect(evaluationsStore.size).toBe(3);
    expect(batchCommitCount).toBe(1);
  });

  it('3. 평가 600건(직원 600명 x 부서 1): commit 2회, 최종 status OPEN, 평가 문서 600개', async () => {
    usersStore.clear();
    for (let i = 0; i < 600; i++) usersStore.set(`emp_${i}`, { company_code: 'COMP_A', dept_id: 'dept_1' });
    const payload = { name: '600명-평가', start_date: '2026-01-01', end_date: '2026-06-30' };
    const res = await createEvaluationPeriod(mockCompanyRef, mockDb, 'COMP_A', 'admin_1', payload);
    expect(res.success).toBe(true);
    expect(batchCommitCount).toBe(2);
    expect(periodsStore.get(res.period_id).status).toBe('OPEN');
    expect(evaluationsStore.size).toBe(600);
  });

  it('4. 평가 600건에서 2번째 commit throw -> reject, 기간 status CREATING, getMboPeriods에 없음', async () => {
    usersStore.clear();
    for (let i = 0; i < 600; i++) usersStore.set(`emp_${i}`, { company_code: 'COMP_A', dept_id: 'dept_1' });
    failAtCommit = 2;
    const payload = { name: '600명-실패', start_date: '2026-01-01', end_date: '2026-06-30' };
    await expect(createEvaluationPeriod(mockCompanyRef, mockDb, 'COMP_A', 'admin_1', payload)).rejects.toThrow();
    const periodEntry = Array.from(periodsStore.values())[0];
    expect(periodEntry.status).toBe('CREATING');
    const periods = await getMboPeriods(mockCompanyRef);
    expect(periods.find((p: any) => p.name === '600명-실패')).toBeUndefined();
  });

  it('5. 4 직후 같은 입력 재호출(throw 해제) -> success, status OPEN, 평가 문서 정확히 600개, 목록 노출', async () => {
    usersStore.clear();
    for (let i = 0; i < 600; i++) usersStore.set(`emp_${i}`, { company_code: 'COMP_A', dept_id: 'dept_1' });
    failAtCommit = 2;
    const payload = { name: '600명-재개', start_date: '2026-01-01', end_date: '2026-06-30' };
    await expect(createEvaluationPeriod(mockCompanyRef, mockDb, 'COMP_A', 'admin_1', payload)).rejects.toThrow();
    expect(evaluationsStore.size).toBe(499);
    failAtCommit = -1;
    const r2 = await createEvaluationPeriod(mockCompanyRef, mockDb, 'COMP_A', 'admin_1', payload);
    expect(r2.success).toBe(true);
    expect(periodsStore.get(r2.period_id).status).toBe('OPEN');
    expect(evaluationsStore.size).toBe(600);
    const periods = await getMboPeriods(mockCompanyRef);
    expect(periods.find((p: any) => p.id === r2.period_id)).toBeDefined();
  });

  it('6. 옛 임의 ID 기간(같은 name/start/end, status OPEN)이 이미 있음 -> 409, 쓰기 0회', async () => {
    periodsStore.set('legacy_random_123', { name: '레거시', start_date: '2026-01-01', end_date: '2026-06-30', status: 'OPEN' });
    const payload = { name: '레거시', start_date: '2026-01-01', end_date: '2026-06-30' };
    const res = await createEvaluationPeriod(mockCompanyRef, mockDb, 'COMP_A', 'admin_1', payload);
    expect(res.status).toBe(409);
    expect(res.error).toBe('같은 평가 기간이 이미 있습니다.');
    expect(batchCommitCount).toBe(0);
    expect(evaluationsStore.size).toBe(0);
  });
});
