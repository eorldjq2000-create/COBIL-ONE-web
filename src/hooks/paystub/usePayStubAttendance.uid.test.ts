import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePayStubAttendance } from './usePayStubAttendance';

let capturedSetAttStats = vi.fn();
let capturedSetAttError = vi.fn();
let capturedSetLoadingAtt = vi.fn();

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: (initial: unknown) => {
      const setter = vi.fn();
      if (initial && typeof initial === 'object' && 'workingDays' in initial) {
        capturedSetAttStats = setter;
      } else if (initial === null) {
        capturedSetAttError = setter;
      } else if (initial === false) {
        capturedSetLoadingAtt = setter;
      }
      return [initial, setter];
    },
    useEffect: (fn: () => unknown) => {
      fn();
    },
  };
});

const mockWhere = vi.fn((field: string, op: string, val: unknown) => ({ field, op, val }));
const mockQuery = vi.fn((...args: unknown[]) => ({ args }));
const mockCollection = vi.fn((...args: unknown[]) => ({ args }));
const mockGetDocs = vi.fn();

vi.mock('firebase/firestore', () => ({
  collection: (...args: unknown[]) => mockCollection(...args),
  where: (field: string, op: string, val: unknown) => mockWhere(field, op, val),
  query: (...args: unknown[]) => mockQuery(...args),
  getDocs: (...args: unknown[]) => mockGetDocs(...args),
}));

vi.mock('@/lib/firebase', () => ({
  db: {},
}));

vi.mock('@/lib/hr/koreaHolidayApi', () => ({
  fetchPublicHolidays: vi.fn().mockResolvedValue({ success: false }),
}));

describe('usePayStubAttendance query branching by employee_uid', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('employee_uid 있음 -> where("uid") 동등 하나만 호출, date where 0회, 월 밖 기록 제외', async () => {
    mockGetDocs.mockResolvedValue({
      docs: [
        {
          data: () => ({
            uid: 'target-uid-100',
            date: '2026-05-15',
            check_in: '09:00',
            check_out: '18:00',
          }),
        },
        {
          data: () => ({
            uid: 'target-uid-100',
            date: '2026-04-20',
            check_in: '09:00',
            check_out: '18:00',
          }),
        },
        {
          data: () => ({
            uid: 'target-uid-100',
            date: '2026-06-02',
            check_in: '09:00',
            check_out: '18:00',
          }),
        },
      ],
    });

    usePayStubAttendance({
      company_code: 'COMP_TEST',
      isOpen: true,
      payroll: {
        month: '2026-05',
        employee_uid: 'target-uid-100',
        employee_name: '홍길동',
      },
    });

    await vi.waitFor(() => {
      expect(capturedSetLoadingAtt).toHaveBeenCalledWith(false);
    });

    expect(mockWhere).toHaveBeenCalledWith('uid', '==', 'target-uid-100');
    expect(mockWhere).toHaveBeenCalledTimes(1);

    const dateWhereCalls = mockWhere.mock.calls.filter((call) => call[0] === 'date');
    expect(dateWhereCalls).toHaveLength(0);

    expect(capturedSetAttStats).toHaveBeenCalledWith(
      expect.objectContaining({
        workingDays: 1,
      })
    );
  });

  it('employee_uid 없음 -> 기존 date 범위 쿼리', async () => {
    mockGetDocs.mockResolvedValue({
      docs: [
        {
          data: () => ({
            employee_name: '홍길동',
            date: '2026-05-15',
            check_in: '09:00',
            check_out: '18:00',
          }),
        },
        {
          data: () => ({
            employee_name: '이순신',
            date: '2026-05-15',
            check_in: '09:00',
            check_out: '18:00',
          }),
        },
      ],
    });

    usePayStubAttendance({
      company_code: 'COMP_TEST',
      isOpen: true,
      payroll: {
        month: '2026-05',
        employee_name: '홍길동',
      },
    });

    await vi.waitFor(() => {
      expect(capturedSetLoadingAtt).toHaveBeenCalledWith(false);
    });

    expect(mockWhere).toHaveBeenCalledWith('date', '>=', '2026-05-01');
    expect(mockWhere).toHaveBeenCalledWith('date', '<=', '2026-05-31');

    const uidWhereCalls = mockWhere.mock.calls.filter((call) => call[0] === 'uid');
    expect(uidWhereCalls).toHaveLength(0);

    expect(capturedSetAttStats).toHaveBeenCalledWith(
      expect.objectContaining({
        workingDays: 1,
      })
    );
  });
});
