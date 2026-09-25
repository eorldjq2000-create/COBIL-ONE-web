import { describe, it, expect, vi } from 'vitest';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
  adminDb: {},
}));

import { getLeavePolicy, getLeaveBalance } from './leaveBalance.service';

function createMockFirestore(data: {
  hrDoc?: any;
  userDoc?: any;
  adjustments?: any[];
  requests?: any[];
}) {
  return {
    collection: vi.fn((colName: string) => {
      if (colName === 'Users') {
        return {
          doc: vi.fn((uid: string) => ({
            get: vi.fn().mockResolvedValue({
              exists: !!data.userDoc,
              data: () => data.userDoc,
            }),
          })),
        };
      }
      if (colName === 'Companies') {
        return {
          doc: vi.fn((company_code: string) => ({
            collection: vi.fn((subCol: string) => {
              if (subCol === 'Settings') {
                return {
                  doc: vi.fn((docId: string) => ({
                    get: vi.fn().mockResolvedValue({
                      exists: !!data.hrDoc,
                      data: () => data.hrDoc,
                    }),
                  })),
                };
              }
              if (subCol === 'LeaveAdjustments') {
                return {
                  where: vi.fn().mockReturnValue({
                    get: vi.fn().mockResolvedValue({
                      forEach: (cb: any) => (data.adjustments || []).forEach((a) => cb({ data: () => a })),
                    }),
                  }),
                };
              }
              if (subCol === 'LeaveRequests') {
                return {
                  where: vi.fn().mockReturnValue({
                    get: vi.fn().mockResolvedValue({
                      forEach: (cb: any) => (data.requests || []).forEach((r) => cb({ data: () => r })),
                    }),
                  }),
                };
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

describe('leaveBalance.service', () => {
  describe('getLeavePolicy', () => {
    it('설정이 없으면 기본값 OFF를 반환한다', async () => {
      const mockDb = createMockFirestore({});
      const policy = await getLeavePolicy('TEST_CO', mockDb);
      expect(policy.mode).toBe('OFF');
    });

    it('설정된 leave_policy.mode를 반환한다', async () => {
      const mockDb = createMockFirestore({
        hrDoc: { leave_policy: { mode: 'HIRE_DATE', updated_by: 'admin1' } },
      });
      const policy = await getLeavePolicy('TEST_CO', mockDb);
      expect(policy.mode).toBe('HIRE_DATE');
      expect(policy.updated_by).toBe('admin1');
    });
  });

  describe('getLeaveBalance', () => {
    it('입사일이 없으면 join_date_missing이 true이고 부여는 0이다', async () => {
      const mockDb = createMockFirestore({
        hrDoc: { leave_policy: { mode: 'HIRE_DATE' } },
        userDoc: { company_code: 'TEST_CO' }, // join_date 없음
      });

      const res = await getLeaveBalance('TEST_CO', 'user1', '2026-03-01', { firestore: mockDb });
      expect(res.join_date_missing).toBe(true);
      expect(res.join_date).toBeNull();
      expect(res.annual.allocated_hours).toBe(0);
      expect(res.monthly.allocated_hours).toBe(0);
    });

    it('HIRE_DATE 모드에서 연차 부여, 조정, 사용, 대기 시간이 정상 집계된다', async () => {
      // 2025-03-02 입사, 2026-03-02 asOf -> 1주년 연차 15일 = 120시간
      const mockDb = createMockFirestore({
        hrDoc: { leave_policy: { mode: 'HIRE_DATE' } },
        userDoc: { company_code: 'TEST_CO', join_date: '2025-03-02' },
        adjustments: [
          { uid: 'user1', bucket: 'ANNUAL', hours: -8, effective_date: '2026-04-10' },
        ],
        requests: [
          {
            uid: 'user1',
            type: 'ANNUAL_DAY',
            status: 'APPROVED',
            start_date: '2026-05-01',
            end_date: '2026-05-02',
            leave_hours: 16,
            leave_bucket: 'ANNUAL',
          },
          {
            uid: 'user1',
            type: 'HALF_AM',
            status: 'PENDING',
            start_date: '2026-06-01',
            end_date: '2026-06-01',
            leave_hours: 4,
            leave_bucket: 'ANNUAL',
          },
          {
            uid: 'user1',
            type: 'ANNUAL_DAY',
            status: 'REJECTED',
            start_date: '2026-07-01',
            end_date: '2026-07-01',
            leave_hours: 8,
            leave_bucket: 'ANNUAL',
          },
        ],
      });

      const res = await getLeaveBalance('TEST_CO', 'user1', '2026-05-10', { firestore: mockDb });
      expect(res.join_date_missing).toBe(false);
      expect(res.annual.allocated_hours).toBe(120);
      expect(res.annual.adjusted_hours).toBe(-8);
      expect(res.annual.used_hours).toBe(16);
      expect(res.annual.pending_hours).toBe(4);
      // balance = 120 - 8 - 16 = 96
      expect(res.annual.balance_hours).toBe(96);
      // available = 96 - 4 = 92
      expect(res.annual.available_hours).toBe(92);
    });

    it('FISCAL_JAN1 모드에서는 hire_date_basis_total을 함께 반환한다', async () => {
      const mockDb = createMockFirestore({
        hrDoc: { leave_policy: { mode: 'FISCAL_JAN1' } },
        userDoc: { company_code: 'TEST_CO', join_date: '2025-07-01' },
      });

      const res = await getLeaveBalance('TEST_CO', 'user1', '2026-01-01', { firestore: mockDb });
      expect(res.mode).toBe('FISCAL_JAN1');
      expect(res.hire_date_basis_total).toBeDefined();
      expect(res.hire_date_basis_total?.monthly_days).toBe(6);
    });

    it('OFF 모드에서는 자동 부여 0시간이고 올해 연도 조정/사용분만 집계된다', async () => {
      const mockDb = createMockFirestore({
        hrDoc: { leave_policy: { mode: 'OFF' } },
        userDoc: { company_code: 'TEST_CO', join_date: '2020-01-01' },
        adjustments: [
          { uid: 'user1', bucket: 'ANNUAL', hours: 24, effective_date: '2026-02-01' },
        ],
        requests: [
          {
            uid: 'user1',
            type: 'ANNUAL_DAY',
            status: 'APPROVED',
            start_date: '2026-03-01',
            end_date: '2026-03-01',
            leave_hours: 8,
            leave_bucket: 'ANNUAL',
          },
        ],
      });

      const res = await getLeaveBalance('TEST_CO', 'user1', '2026-04-01', { firestore: mockDb });
      expect(res.annual.allocated_hours).toBe(0);
      expect(res.annual.adjusted_hours).toBe(24);
      expect(res.annual.used_hours).toBe(8);
      expect(res.annual.balance_hours).toBe(16);
      expect(res.annual.available_hours).toBe(16);
    });
  });
});
