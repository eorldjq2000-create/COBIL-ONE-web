import { describe, expect, it } from 'vitest';
import { buildHrDashboardResult } from './buildHrDashboardResult';
import { DEMO_STAFF, DEMO_PAYROLLS } from '@/lib/demoData';

describe('buildHrDashboardResult — Demo mode separation', () => {
  const mockStaff1 = { id: 'staff-1', name: '홍길동' };
  const mockStaff2 = { id: 'staff-2', name: '이순신' };
  const mockPayroll1 = { id: 'pr-1', total: 3000000 };
  const mockPayroll2 = { id: 'pr-2', total: 4000000 };

  const createBaseState = (overrides: Record<string, any> = {}) => ({
    allStaff: [],
    payrolls: [],
    isDemoMode: false,
    loading: false,
    ...overrides,
  });

  it('데모 모드 + 실제 직원 2명 -> 실제 직원 2명만 반환 (데모 데이터 섞이지 않음)', () => {
    const state = createBaseState({
      isDemoMode: true,
      allStaff: [mockStaff1, mockStaff2],
      payrolls: [mockPayroll1, mockPayroll2],
    });

    const result = buildHrDashboardResult(state);
    expect(result.allStaff).toEqual([mockStaff1, mockStaff2]);
    expect(result.allStaff).toHaveLength(2);
    expect(result.payrolls).toEqual([mockPayroll1, mockPayroll2]);
    expect(result.payrolls).toHaveLength(2);
  });

  it('데모 모드 + 0명 -> 데모 목록 반환', () => {
    const state = createBaseState({
      isDemoMode: true,
      allStaff: [],
      payrolls: [],
    });

    const result = buildHrDashboardResult(state);
    expect(result.allStaff).toEqual(DEMO_STAFF);
    expect(result.payrolls).toEqual(DEMO_PAYROLLS);
  });

  it('데모 모드 아님 -> 실제 목록 그대로 반환 (직원/급여)', () => {
    const stateWithStaff = createBaseState({
      isDemoMode: false,
      allStaff: [mockStaff1],
      payrolls: [mockPayroll1],
    });

    const resultWithStaff = buildHrDashboardResult(stateWithStaff);
    expect(resultWithStaff.allStaff).toEqual([mockStaff1]);
    expect(resultWithStaff.payrolls).toEqual([mockPayroll1]);

    const stateEmpty = createBaseState({
      isDemoMode: false,
      allStaff: [],
      payrolls: [],
    });

    const resultEmpty = buildHrDashboardResult(stateEmpty);
    expect(resultEmpty.allStaff).toEqual([]);
    expect(resultEmpty.payrolls).toEqual([]);
  });
});
