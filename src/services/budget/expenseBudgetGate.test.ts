import { describe, it, expect, vi, beforeEach } from 'vitest';
import { prepareExpenseBudget, notifyBudgetCrossing } from './expenseBudgetGate';
import { NotificationTriggerService } from '@/services/notification-trigger.service';

vi.mock('@/services/notification-trigger.service', () => ({
  NotificationTriggerService: { sendNotification: vi.fn().mockResolvedValue({ success: true }) },
}));

describe('expenseBudgetGate', () => {
  let mockDb: any;
  beforeEach(() => { vi.clearAllMocks(); });

  const setupMockDb = (opts: {
    rank?: string; role?: string; dept_ids?: string[];
    budgets?: Record<string, any>; depts?: Record<string, any>; ceoDoc?: any; journals?: any[];
  } = {}) => {
    const usersMap: Record<string, any> = {
      'user-1': { company_code: 'COMP_A', rank: opts.rank || '사원', role: opts.role || 'user', dept_ids: opts.dept_ids || ['dept-1'] },
      'ceo-1': { company_code: 'COMP_A', user_name: '대표이사', rank: '대표', role: 'user' },
    };
    const deptsList = Object.entries(opts.depts || { 'dept-1': { dept_name: '영업부' } }).map(([id, d]) => ({ id, ...d }));

    mockDb = {
      collection: vi.fn((colName: string) => {
        if (colName === 'Users') {
          return {
            doc: vi.fn((uid: string) => ({ get: vi.fn().mockResolvedValue({ exists: !!usersMap[uid], data: () => usersMap[uid] }) })),
            where: vi.fn(() => ({
              where: vi.fn(() => ({ limit: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: opts.ceoDoc ? [opts.ceoDoc] : [{ id: 'ceo-1', data: () => usersMap['ceo-1'] }] }) })) })),
            })),
          };
        }
        return {
          doc: vi.fn((company_code: string) => ({
            collection: vi.fn((subCol: string) => {
              if (subCol === 'Departments') {
                return {
                  get: vi.fn().mockResolvedValue({ docs: deptsList.map(d => ({ id: d.id, data: () => d })) }),
                  doc: vi.fn((dId: string) => ({ get: vi.fn().mockResolvedValue({ exists: !!opts.depts?.[dId], data: () => opts.depts?.[dId] || {} }) })),
                };
              }
              if (subCol === 'Budgets') {
                return {
                  doc: vi.fn((bId: string) => ({ get: vi.fn().mockResolvedValue({ exists: !!opts.budgets?.[bId], data: () => opts.budgets?.[bId], id: bId }) })),
                };
              }
              if (subCol === 'Settings') {
                return {
                  doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }) })),
                };
              }
              if (subCol === 'JournalEntries') {
                return {
                  where: vi.fn().mockReturnThis(),
                  select: vi.fn().mockReturnThis(),
                  get: vi.fn().mockResolvedValue({ docs: (opts.journals || []).map(j => ({ id: j.id || 'j1', data: () => j })) }),
                };
              }
              return { doc: vi.fn() };
            }),
          })),
        };
      }),
    };
  };

  it('날짜가 2026-02-30이면 400 INVALID_DATE 발생', async () => {
    setupMockDb();
    await expect(prepareExpenseBudget(mockDb, 'COMP_A', 'user-1', { date: '2026-02-30', amount: 1000 }))
      .rejects.toMatchObject({ status: 400, code: 'INVALID_DATE' });
  });

  it('부서 2개이고 미선택 시 400 DEPARTMENT_REQUIRED, 카드청구는 null', async () => {
    setupMockDb({ dept_ids: ['d1', 'd2'], depts: { d1: {}, d2: {} } });
    await expect(prepareExpenseBudget(mockDb, 'COMP_A', 'user-1', { amount: 1000 }))
      .rejects.toMatchObject({ status: 400, code: 'DEPARTMENT_REQUIRED' });
    const cardRes = await prepareExpenseBudget(mockDb, 'COMP_A', 'user-1', { amount: 1000 }, { cardTransactionId: 'card-1' });
    expect(cardRes.department_id).toBeNull();
  });

  it('남의 부서 선택 시 403, 일반 직원이 COMMON 선택 시 403', async () => {
    setupMockDb({ dept_ids: ['d1'], depts: { d1: {}, d2: {} } });
    await expect(prepareExpenseBudget(mockDb, 'COMP_A', 'user-1', { department_id: 'd2', amount: 1000 }))
      .rejects.toMatchObject({ status: 403, code: 'DEPARTMENT_NOT_ALLOWED' });
    await expect(prepareExpenseBudget(mockDb, 'COMP_A', 'user-1', { department_id: 'COMMON', amount: 1000 }))
      .rejects.toMatchObject({ status: 403, code: 'DEPARTMENT_NOT_ALLOWED' });
  });

  it('차단 기준 초과 시 409 BUDGET_BLOCKED (대표 승인 요청 안내)', async () => {
    setupMockDb({
      dept_ids: ['dept-1'],
      depts: { 'dept-1': { dept_name: '영업부' } },
      budgets: { '2026_dept-1': { total_allocated: 100000, block_from_pct: 100, department: '영업부' } },
    });
    await expect(prepareExpenseBudget(mockDb, 'COMP_A', 'user-1', { date: '2026-05-10', amount: 120000 }))
      .rejects.toMatchObject({ status: 409, code: 'BUDGET_BLOCKED' });
  });

  it('차단 기준 초과라도 budget_override_request=true면 결재선 끝에 대표 추가 및 budget_override 생성', async () => {
    setupMockDb({
      dept_ids: ['dept-1'],
      depts: { 'dept-1': { dept_name: '영업부' } },
      budgets: { '2026_dept-1': { total_allocated: 100000, block_from_pct: 100, department: '영업부' } },
    });
    const res = await prepareExpenseBudget(mockDb, 'COMP_A', 'user-1', {
      date: '2026-05-10', amount: 120000, budget_override_request: true, approval_line: [{ uid: 'mgr-1', approverUid: 'mgr-1' }],
    });
    expect(res.budget_override).toBeDefined();
    expect(res.appendApprover?.rank).toBe('대표');
  });

  it('이미 지출된 경우(cardTransactionId / alreadySpent) 차단 우회 BLOCK_BYPASSED', async () => {
    setupMockDb({
      dept_ids: ['dept-1'],
      depts: { 'dept-1': { dept_name: '영업부' } },
      budgets: { '2026_dept-1': { total_allocated: 100000, block_from_pct: 100 } },
    });
    const res = await prepareExpenseBudget(mockDb, 'COMP_A', 'user-1', { date: '2026-05-10', amount: 120000, department_id: 'dept-1' }, { alreadySpent: true });
    expect(res.budget_check.level).toBe('BLOCK_BYPASSED');
    expect(res.budget_check.bypass_reason).toBe('ALREADY_SPENT');
  });

  it('기안자가 대표인 경우 차단 우회 OWNER_REQUEST', async () => {
    setupMockDb({
      rank: '대표', dept_ids: ['dept-1'],
      depts: { 'dept-1': { dept_name: '영업부' } },
      budgets: { '2026_dept-1': { total_allocated: 100000, block_from_pct: 100 } },
    });
    const res = await prepareExpenseBudget(mockDb, 'COMP_A', 'user-1', { date: '2026-05-10', amount: 120000 });
    expect(res.budget_check.level).toBe('BLOCK_BYPASSED');
    expect(res.budget_check.bypass_reason).toBe('OWNER_REQUEST');
  });

  it('알림: 79%->81% INFO 2건(수신자+브로드캐스트), 81%->85% 0건, 95%->110% WARNING만 1회', async () => {
    setupMockDb({
      depts: { 'dept-1': { dept_name: '영업부', head_uid: 'head-1', executive_uid: 'exec-1' } },
      budgets: { '2026_dept-1': { total_allocated: 100000, department: '영업부' } },
      journals: [{ date: '2026-05-01', status: 'POSTED', lines: [{ account_code: '813', debit: 81000, credit: 0 }] }],
    });
    // 79,000 -> 81,000 (after=81000, amount=2000 -> before=79000): 80% crossed
    await notifyBudgetCrossing({ db: mockDb, company_code: 'COMP_A', department_id: 'dept-1', account_code: '813', date: '2026-05-10', amount: 2000 });
    expect(NotificationTriggerService.sendNotification).toHaveBeenCalledTimes(2);

    vi.clearAllMocks();
    // 81,000 -> 85,000 (after=85000, amount=4000 -> before=81000): neither 80 nor 100 crossed
    setupMockDb({
      depts: { 'dept-1': { dept_name: '영업부', head_uid: 'head-1' } },
      budgets: { '2026_dept-1': { total_allocated: 100000, department: '영업부' } },
      journals: [{ date: '2026-05-01', status: 'POSTED', lines: [{ account_code: '813', debit: 85000, credit: 0 }] }],
    });
    await notifyBudgetCrossing({ db: mockDb, company_code: 'COMP_A', department_id: 'dept-1', account_code: '813', date: '2026-05-10', amount: 4000 });
    expect(NotificationTriggerService.sendNotification).not.toHaveBeenCalled();

    vi.clearAllMocks();
    // 95,000 -> 110,000 (after=110000, amount=15000 -> before=95000): 100% crossed -> WARNING
    setupMockDb({
      depts: { 'dept-1': { dept_name: '영업부', head_uid: 'head-1' } },
      budgets: { '2026_dept-1': { total_allocated: 100000, department: '영업부' } },
      journals: [{ date: '2026-05-01', status: 'POSTED', lines: [{ account_code: '813', debit: 110000, credit: 0 }] }],
    });
    await notifyBudgetCrossing({ db: mockDb, company_code: 'COMP_A', department_id: 'dept-1', account_code: '813', date: '2026-05-10', amount: 15000 });
    expect(NotificationTriggerService.sendNotification).toHaveBeenCalledWith(
      'COMP_A', expect.objectContaining({ type: 'WARNING', title: expect.stringContaining('예산 초과') })
    );
  });

  it('alreadySpent 일 때 비정형 날짜(2026.09.26)는 400 대신 정규화되어 통과', async () => {
    setupMockDb({
      dept_ids: ['dept-1'],
      depts: { 'dept-1': { dept_name: '영업부' } },
      budgets: { '2026_dept-1': { total_allocated: 1000000, block_from_pct: 100 } },
    });
    const res = await prepareExpenseBudget(mockDb, 'COMP_A', 'user-1', { date: '2026.09.26', amount: 1000, department_id: 'dept-1' }, { alreadySpent: true });
    expect(res.date).toBe('2026-09-26');
  });

  it("account_code '811 '·'811abc' 등 정리 전후가 다른 입력으로 한도 초과 계정(848)에 요청 → 차단(409)", async () => {
    setupMockDb({
      dept_ids: ['dept-1'],
      depts: { 'dept-1': { dept_name: '영업부' } },
      budgets: {
        '2026_dept-1': {
          total_allocated: 500000,
          account_limits: { '848': { amount: 50000, block_from_pct: 100 } },
          department: '영업부',
        },
      },
    });
    for (const invalidCode of ['811 ', '811abc']) {
      await expect(prepareExpenseBudget(mockDb, 'COMP_A', 'user-1', {
        date: '2026-05-10', amount: 60000, account_code: invalidCode, department_id: 'dept-1',
      })).rejects.toMatchObject({ status: 409, code: 'BUDGET_BLOCKED' });
    }
  });
});

