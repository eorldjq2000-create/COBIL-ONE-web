import { describe, it, expect } from 'vitest';
import {
  isJournalCountable,
  isJournalPending,
  get8xxNetLines,
  calcRate,
  levelOf,
  resolveDepartment,
  evaluateRequest,
  summarizeBudgets,
  DEFAULT_BUDGET_POLICY,
} from './budgetControl';

describe('budgetControl pure functions', () => {
  it('상태 규칙: 없음, POSTED, APPROVED는 실적 / DRAFT는 대기 / VOID, REJECTED는 무시', () => {
    expect(isJournalCountable(undefined)).toBe(true);
    expect(isJournalCountable('POSTED')).toBe(true);
    expect(isJournalCountable('APPROVED')).toBe(true);
    expect(isJournalCountable('DRAFT')).toBe(false);
    expect(isJournalCountable('VOID')).toBe(false);
    expect(isJournalCountable('REJECTED')).toBe(false);

    expect(isJournalPending('DRAFT')).toBe(true);
    expect(isJournalPending('POSTED')).toBe(false);
  });

  it('8xx 순액 계산 및 1xx, 952 제외 확인', () => {
    const lines = [
      { account_code: '101', debit: 1000, credit: 0 },
      { account_code: '813', debit: 5000, credit: 1000 }, // net 4000
      { account_code: '813', debit: 0, credit: 1000 },    // net -1000 (환입)
      { account_code: '952', debit: 2000, credit: 0 },    // 8xx 아님
    ];
    const res = get8xxNetLines(lines);
    expect(res).toEqual([
      { code: '813', net: 4000 },
      { code: '813', net: -1000 },
    ]);
  });

  it('숫자 account_code(811)도 정상적으로 문자열 변환되어 집계됨', () => {
    const lines = [
      { account_code: 811 as any, debit: 30000, credit: 0 },
      { account_code: '103', debit: 0, credit: 30000 },
    ];
    const res = get8xxNetLines(lines);
    expect(res).toEqual([{ code: '811', net: 30000 }]);
  });

  it('집행률 내림 및 한도 0/초과 처리', () => {
    expect(calcRate(999, 1000)).toBe(99.9);
    expect(calcRate(1125, 1000)).toBe(112.5);
    expect(calcRate(500, 0)).toBeNull();
  });

  it('levelOf 경계값 검증 (79.9, 80, 99.9, 100, block_from_pct)', () => {
    expect(levelOf(79.9)).toBe('NONE');
    expect(levelOf(80.0)).toBe('NOTIFY');
    expect(levelOf(99.9)).toBe('NOTIFY');
    expect(levelOf(100.0)).toBe('WARN');
    expect(levelOf(109.9, 110)).toBe('WARN');
    expect(levelOf(110.0, 110)).toBe('BLOCK');
  });

  it('resolveDepartment 규칙 표 7가지 상황', () => {
    const all = new Set(['d1', 'd2']);
    // 1. requested 있음 + 재무 -> 실존 부서 or COMMON
    expect(resolveDepartment({ deptIds: [], requested: 'd1', isFinanceWriter: true, kind: 'REQUEST', allDeptIds: all })).toBe('d1');
    expect(resolveDepartment({ deptIds: [], requested: 'COMMON', isFinanceWriter: true, kind: 'REQUEST', allDeptIds: all })).toBe('COMMON');
    expect(() => resolveDepartment({ deptIds: [], requested: 'none', isFinanceWriter: true, kind: 'REQUEST', allDeptIds: all })).toThrow();

    // 2. requested 있음 + 일반 -> 소속 부서만 (COMMON 거부)
    expect(resolveDepartment({ deptIds: ['d1'], requested: 'd1', isFinanceWriter: false, kind: 'REQUEST' })).toBe('d1');
    expect(() => resolveDepartment({ deptIds: ['d1'], requested: 'd2', isFinanceWriter: false, kind: 'REQUEST' })).toThrow();
    expect(() => resolveDepartment({ deptIds: ['d1'], requested: 'COMMON', isFinanceWriter: false, kind: 'REQUEST' })).toThrow();

    // 3. 없음 + 소속 1개 -> 그 부서
    expect(resolveDepartment({ deptIds: ['d1'], isFinanceWriter: false, kind: 'REQUEST' })).toBe('d1');
    // 4. 없음 + 소속 0개 -> null
    expect(resolveDepartment({ deptIds: [], isFinanceWriter: false, kind: 'REQUEST' })).toBeNull();
    // 5. 없음 + 소속 2개 이상 + REQUEST/QUICK -> 400
    expect(() => resolveDepartment({ deptIds: ['d1', 'd2'], isFinanceWriter: false, kind: 'REQUEST' })).toThrow();
    expect(() => resolveDepartment({ deptIds: ['d1', 'd2'], isFinanceWriter: false, kind: 'QUICK' })).toThrow();
    // 6. 없음 + 소속 2개 이상 + CARD -> null
    expect(resolveDepartment({ deptIds: ['d1', 'd2'], isFinanceWriter: false, kind: 'CARD' })).toBeNull();
    // 7. FINANCE -> requested ?? null
    expect(resolveDepartment({ deptIds: ['d1'], requested: null, isFinanceWriter: true, kind: 'FINANCE' })).toBeNull();
  });

  it('evaluateRequest 기안 사전 판정', () => {
    // 1. 라인 없음 -> NONE
    expect(evaluateRequest({ policy: DEFAULT_BUDGET_POLICY, deptJournals: [], accountCode: '813', date: '2026-05-10', amount: 1000 })).toEqual({
      level: 'NONE', scope: null, line_id: null, projected_pct: null,
    });
    // 2. 비통제 계정(801 급여) -> NONE
    const line = { id: 'l1', year: '2026', total_allocated: 1000000, block_from_pct: 100 };
    expect(evaluateRequest({ line, policy: DEFAULT_BUDGET_POLICY, deptJournals: [], accountCode: '801', date: '2026-05-10', amount: 1000 })).toEqual({
      level: 'NONE', scope: null, line_id: 'l1', projected_pct: null,
    });
    // 3. 부서 초과 판정
    const resDept = evaluateRequest({ line, policy: DEFAULT_BUDGET_POLICY, deptJournals: [], accountCode: '813', date: '2026-05-10', amount: 1000000 });
    expect(resDept.level).toBe('BLOCK');
    expect(resDept.scope).toBe('DEPARTMENT');

    // 4. 계정 한도 우선 (부서는 80% NOTIFY인데 계정 한도는 110% BLOCK)
    const lineWithLim = {
      ...line,
      total_allocated: 1000000,
      account_limits: { '813': { amount: 100000, period: 'MONTH' as const, block_from_pct: 100 } },
    };
    const resAcct = evaluateRequest({ line: lineWithLim, policy: DEFAULT_BUDGET_POLICY, deptJournals: [], accountCode: '813', date: '2026-05-10', amount: 100000 });
    expect(resAcct.level).toBe('BLOCK');
    expect(resAcct.scope).toBe('ACCOUNT');
  });

  it('summarizeBudgets 집계 및 미배정 사유 3종', () => {
    const lines = [
      { id: '2026_d1', year: '2026', dept_id: 'd1', total_allocated: 1000000 },
    ];
    const departments = [{ id: 'd1', dept_name: '영업부' }, { id: 'd2', dept_name: '개발부' }];
    const journals = [
      // 1. 정상 귀속 (813 접대비 200,000)
      { id: 'j1', date: '2026-03-01', department_id: 'd1', status: 'POSTED', lines: [{ account_code: '813', debit: 200000, credit: 0 }] },
      // 2. DRAFT 대기 (813 접대비 50,000)
      { id: 'j2', date: '2026-03-02', department_id: 'd1', status: 'DRAFT', lines: [{ account_code: '813', debit: 50000, credit: 0 }] },
      // 3. 미배정 NO_DEPARTMENT (부서 없음)
      { id: 'j3', date: '2026-03-03', department_id: null, status: 'POSTED', lines: [{ account_code: '812', debit: 30000, credit: 0 }] },
      // 4. 미배정 UNKNOWN_DEPARTMENT (삭제된 부서)
      { id: 'j4', date: '2026-03-04', department_id: 'deleted_d', status: 'POSTED', lines: [{ account_code: '812', debit: 40000, credit: 0 }] },
      // 5. 미배정 NO_BUDGET_FOR_YEAR (부서는 있으나 2026 예산 없음)
      { id: 'j5', date: '2026-03-05', department_id: 'd2', status: 'POSTED', lines: [{ account_code: '812', debit: 50000, credit: 0 }] },
      // 6. 비통제 계정(801 급여) 미배정 -> unassigned에 카운트되지 않음
      { id: 'j6', date: '2026-03-06', department_id: null, status: 'POSTED', lines: [{ account_code: '801', debit: 5000000, credit: 0 }] },
    ];

    const sum = summarizeBudgets({
      year: '2026', month: '2026-03', scope: 'ALL', canWrite: true,
      policy: DEFAULT_BUDGET_POLICY, lines, journals, departments,
    });

    expect(sum.lines[0].actual).toBe(200000);
    expect(sum.lines[0].pending).toBe(50000);
    expect(sum.lines[0].rate).toBe(20.0);
    expect(sum.unassigned?.amount).toBe(120000); // 30000 + 40000 + 50000 (801 제외)
    expect(sum.unassigned?.count).toBe(3);
    expect(sum.unassigned?.by_reason).toEqual({
      NO_DEPARTMENT: 1,
      UNKNOWN_DEPARTMENT: 1,
      NO_BUDGET_FOR_YEAR: 1,
    });
  });
});
