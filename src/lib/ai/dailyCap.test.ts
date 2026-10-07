import { describe, expect, it, vi, beforeEach } from 'vitest';
import { assertDailyAiCap } from './dailyCap';
import { kstMidnight, toKstYearMonth } from '@/lib/kst';

describe('assertDailyAiCap', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  function createMockDb(options: {
    policyData?: any;
    policyExists?: boolean;
    policyThrow?: boolean;
    logs?: any[];
    logsThrow?: boolean;
    onLogsQuery?: (queries: Array<{ field: string; op: string; value: any }>) => void;
  }) {
    const {
      policyData = {},
      policyExists = true,
      policyThrow = false,
      logs = [],
      logsThrow = false,
      onLogsQuery,
    } = options;

    const queries: Array<{ field: string; op: string; value: any }> = [];

    const mockAiPolicyDoc = {
      exists: policyExists,
      data: () => policyData,
      get: vi.fn(async () => {
        if (policyThrow) throw new Error('Policy DB Error');
        return {
          exists: policyExists,
          data: () => policyData,
        };
      }),
    };

    const mockLogsCollection = {
      where: vi.fn(function (this: any, field: string, op: string, value: any) {
        queries.push({ field, op, value });
        return {
          where: mockLogsCollection.where,
          get: vi.fn(async () => {
            if (onLogsQuery) onLogsQuery(queries);
            if (logsThrow) throw new Error('Logs DB Error');
            return {
              docs: logs.map((log) => ({
                id: log.id || 'log-1',
                data: () => log,
              })),
            };
          }),
        };
      }),
    };

    return {
      collection: vi.fn((colName: string) => {
        if (colName === 'Companies') {
          return {
            doc: vi.fn((_companyCode: string) => ({
              collection: vi.fn((subCol: string) => {
                if (subCol === 'Settings') {
                  return {
                    doc: vi.fn((docId: string) => {
                      if (docId === 'ai_policy') return mockAiPolicyDoc;
                      return { get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }) };
                    }),
                  };
                }
                if (subCol === 'AiUsageLogs') {
                  return mockLogsCollection;
                }
                return { doc: vi.fn() };
              }),
            })),
          };
        }
        return { doc: vi.fn() };
      }),
    };
  }

  it('설정 문서 없음 → 기본 1,000 토큰 한도 적용 (995 + 10 = 거부)', async () => {
    const db = createMockDb({
      policyExists: false,
      logs: [{ tokens: 995, created_at: new Date() }],
    });

    const result = await assertDailyAiCap(db, 'COMP_1', 'user-1', 10);
    expect(result).toEqual({ ok: false, cap: 1000, used: 995 });
  });

  it('설정 값이 0 → 무제한 (즉시 통과)', async () => {
    const db = createMockDb({
      policyData: { daily_token_cap_per_user: 0 },
      logs: [{ tokens: 50000, created_at: new Date() }],
    });

    const result = await assertDailyAiCap(db, 'COMP_1', 'user-1', 100);
    expect(result).toEqual({ ok: true });
  });

  it('설정 값이 음수 → 1,000 토큰으로 취급', async () => {
    const db = createMockDb({
      policyData: { daily_token_cap_per_user: -500 },
      logs: [{ tokens: 995, created_at: new Date() }],
    });

    const result = await assertDailyAiCap(db, 'COMP_1', 'user-1', 10);
    expect(result).toEqual({ ok: false, cap: 1000, used: 995 });
  });

  it('오늘 900 사용 + 10 → ok (총 910 <= 1000)', async () => {
    const db = createMockDb({
      policyData: { daily_token_cap_per_user: 1000 },
      logs: [{ tokens: 900, created_at: new Date() }],
    });

    const result = await assertDailyAiCap(db, 'COMP_1', 'user-1', 10);
    expect(result).toEqual({ ok: true });
  });

  it('오늘 995 + 10 → 거부 (총 1005 > 1000)', async () => {
    const db = createMockDb({
      policyData: { daily_token_cap_per_user: 1000 },
      logs: [{ tokens: 995, created_at: new Date() }],
    });

    const result = await assertDailyAiCap(db, 'COMP_1', 'user-1', 10);
    expect(result).toEqual({ ok: false, cap: 1000, used: 995 });
  });

  it('어제 사용분은 합계에서 제외 (KST 자정 경계: 오늘 00:00:00 포함, 전날 23:59:59 제외)', async () => {
    const todayMidnight = kstMidnight(0);
    const yesterdayLate = new Date(todayMidnight.getTime() - 1000); // 전날 23:59:59 KST

    const db = createMockDb({
      policyData: { daily_token_cap_per_user: 1000 },
      logs: [
        { tokens: 500, created_at: { toDate: () => todayMidnight } }, // 오늘 00:00:00 (포함)
        { tokens: 500, created_at: yesterdayLate }, // 전날 23:59:59 (제외)
      ],
    });

    const result = await assertDailyAiCap(db, 'COMP_1', 'user-1', 10);
    // 오늘 사용량 500 + 10 = 510 <= 1000 이므로 통과
    expect(result).toEqual({ ok: true });
  });

  it('다른 uid 사용분 제외 (쿼리 조건 uid 및 month 일치 단언)', async () => {
    let capturedQueries: Array<{ field: string; op: string; value: any }> = [];
    const db = createMockDb({
      onLogsQuery: (q) => {
        capturedQueries = [...q];
      },
    });

    await assertDailyAiCap(db, 'COMP_1', 'target-user-99', 10);

    const uidQuery = capturedQueries.find((q) => q.field === 'uid');
    const monthQuery = capturedQueries.find((q) => q.field === 'month');

    expect(uidQuery).toBeDefined();
    expect(uidQuery?.op).toBe('==');
    expect(uidQuery?.value).toBe('target-user-99');

    expect(monthQuery).toBeDefined();
    expect(monthQuery?.op).toBe('==');
    expect(monthQuery?.value).toBe(toKstYearMonth());
  });

  it('쿼리 throw → 서비스 중단 방지 ok:true 반환', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const db = createMockDb({ logsThrow: true });

    const result = await assertDailyAiCap(db, 'COMP_1', 'user-1', 10);
    expect(result).toEqual({ ok: true });
    expect(consoleErrorSpy).toHaveBeenCalled();
    consoleErrorSpy.mockRestore();
  });
});
