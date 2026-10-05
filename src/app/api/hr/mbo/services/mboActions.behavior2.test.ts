import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createEvaluationPeriod, closeEvaluationPeriod } from './mboPeriodActions';

describe('HR MBO Period Actions Behavior — mboPeriodActions', () => {
  let periodsStore: Map<string, any>;
  let evaluationsStore: Map<string, any>;
  let usersStore: Map<string, any>;
  let deptsStore: Map<string, any>;
  let batchCommitCount: number;

  const makePeriodDoc = (id?: string) => {
    const docId = id || `period_${periodsStore.size + 1}`;
    return {
      id: docId,
      type: 'period',
      get: async () => ({ id: docId, exists: periodsStore.has(docId), data: () => periodsStore.get(docId) }),
      set: async (data: any) => periodsStore.set(docId, data),
      update: async (data: any) => {
        const prev = periodsStore.get(docId) || {};
        periodsStore.set(docId, { ...prev, ...data });
      },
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
    collection: (colName: string) => {
      if (colName === 'MboEvaluationPeriods') {
        return {
          doc: (id?: string) => makePeriodDoc(id),
          where: (f: string, _op: string, v: any) => makePeriodQuery([{ f, v }]),
        };
      }
      if (colName === 'Departments') {
        return {
          get: async () => ({
            docs: Array.from(deptsStore.entries()).map(([id, data]) => ({ id, data: () => data })),
          }),
        };
      }
      if (colName === 'MboEvaluations') {
        return {
          doc: (id?: string) => {
            const docId = id || `eval_${evaluationsStore.size + 1}`;
            return { id: docId, type: 'eval' };
          },
        };
      }
      throw new Error(`Unexpected collection in companyRef: ${colName}`);
    },
  };

  const createMockDb = (failBatch = false) => ({
    collection: (colName: string) => {
      if (colName === 'Users') {
        return {
          where: (f: string, _op: string, val: any) => ({
            get: async () => ({
              docs: Array.from(usersStore.entries())
                .filter(([_id, u]) => u[f] === val)
                .map(([id, u]) => ({ id, data: () => u })),
            }),
          }),
        };
      }
      throw new Error(`Unexpected collection in db: ${colName}`);
    },
    batch: () => {
      const ops: any[] = [];
      return {
        set: (ref: any, data: any) => ops.push({ ref, data }),
        commit: async () => {
          if (failBatch) throw new Error('Firestore batch commit failure');
          batchCommitCount++;
          ops.forEach((op) => {
            if (op.ref.type === 'period') {
              periodsStore.set(op.ref.id, op.data);
            } else {
              evaluationsStore.set(op.ref.id, op.data);
            }
          });
        },
      };
    },
  });

  beforeEach(() => {
    vi.clearAllMocks();
    periodsStore = new Map();
    evaluationsStore = new Map();
    deptsStore = new Map([
      ['dept_1', { dept_name: '개발팀', branch: '본사', head_uid: 'h1', executive_uid: 'e1' }],
      ['dept_2', { dept_name: '기획팀', branch: '본사', head_uid: 'h2', executive_uid: 'e1' }],
    ]);
    usersStore = new Map([
      ['u1', { company_code: 'COMP_A', user_name: '직원1', dept_ids: ['dept_1', 'dept_2'] }],
      ['u2', { company_code: 'COMP_A', email: 'u2@test.com', dept_id: 'dept_1' }],
      ['u3', { company_code: 'COMP_A', user_name: '미배정직원', dept_ids: [] }],
      ['u4', { company_code: 'COMP_A', user_name: '유령부서직원', dept_ids: ['dept_999'] }],
    ]);
    batchCommitCount = 0;
  });

  describe('1. createEvaluationPeriod', () => {
    it('입력 검증 실패: name, start_date, end_date 누락 시 400 반환 및 쓰기 0회', async () => {
      const db = createMockDb();
      const r1 = await createEvaluationPeriod(mockCompanyRef, db, 'COMP_A', 'admin_1', { start_date: '2026-01-01', end_date: '2026-06-30' });
      const r2 = await createEvaluationPeriod(mockCompanyRef, db, 'COMP_A', 'admin_1', { name: '2026-1', end_date: '2026-06-30' });
      const r3 = await createEvaluationPeriod(mockCompanyRef, db, 'COMP_A', 'admin_1', { name: '2026-1', start_date: '2026-01-01' });
      expect([r1.status, r2.status, r3.status]).toEqual([400, 400, 400]);
      expect(periodsStore.size).toBe(0);
      expect(batchCommitCount).toBe(0);
    });

    it('정상 경로: 기간 생성 및 부서 소속 직원별 평가 문서 일괄 생성', async () => {
      const db = createMockDb();
      const res = await createEvaluationPeriod(mockCompanyRef, db, 'COMP_A', 'admin_1', {
        name: '2026년 상반기 MBO',
        start_date: '2026-01-01',
        end_date: '2026-06-30',
      });
      expect(res.success).toBe(true);
      expect(res.created_evaluations_count).toBe(3);
      expect(batchCommitCount).toBe(1);
      expect(periodsStore.size).toBe(1);
      expect(periodsStore.get(res.period_id).status).toBe('OPEN');
    });

    it('부분 실패 방어: 배치 커밋 실패 시 period 문서도 생성되지 않음 (원자적 보장)', async () => {
      const dbFail = createMockDb(true);
      await expect(
        createEvaluationPeriod(mockCompanyRef, dbFail, 'COMP_A', 'admin_1', {
          name: '2026 상반기',
          start_date: '2026-01-01',
          end_date: '2026-06-30',
        })
      ).rejects.toThrow('Firestore batch commit failure');

      expect(periodsStore.size).toBe(0);
      expect(evaluationsStore.size).toBe(0);
    });

    it('중복 방어: 동일 기간으로 2회 생성 시 409 반환 및 쓰기 0회', async () => {
      const db = createMockDb();
      const payload = { name: '동일기간', start_date: '2026-01-01', end_date: '2026-06-30' };
      const r1 = await createEvaluationPeriod(mockCompanyRef, db, 'COMP_A', 'admin_1', payload);
      expect(r1.success).toBe(true);
      const r2 = await createEvaluationPeriod(mockCompanyRef, db, 'COMP_A', 'admin_1', payload);
      expect(r2.status).toBe(409);
      expect(r2.error).toBe('같은 평가 기간이 이미 있습니다.');
      expect(periodsStore.size).toBe(1);
    });
  });

  describe('2. closeEvaluationPeriod', () => {
    it('입력 검증 실패: period_id 누락 시 400 반환', async () => {
      const res = await closeEvaluationPeriod(mockCompanyRef, 'admin_1', {});
      expect(res.status).toBe(400);
      expect(res.error).toBe('period_id가 필요합니다.');
    });

    it('미존재 기간 종료: 404 반환', async () => {
      const res = await closeEvaluationPeriod(mockCompanyRef, 'admin_1', { period_id: 'period_none' });
      expect(res.status).toBe(404);
      expect(res.error).toBe('평가 기간을 찾을 수 없습니다.');
    });

    it('정상 종료: period 문서 status를 CLOSED로 갱신', async () => {
      periodsStore.set('period_target', { name: '2026 상반기', status: 'OPEN' });
      const res = await closeEvaluationPeriod(mockCompanyRef, 'admin_1', { period_id: 'period_target' });
      expect(res.success).toBe(true);
      const p = periodsStore.get('period_target');
      expect(p.status).toBe('CLOSED');
      expect(p.closed_by).toBe('admin_1');
      expect(p.closed_at).toBeDefined();
    });
  });
});
