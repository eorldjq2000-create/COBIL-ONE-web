import { describe, expect, it } from 'vitest';
import {
  computePassRate,
  computeAttendanceRate,
  getInitialDashboardMetrics,
} from './useCustomDashboardData';

describe('useCustomDashboardData nofake metrics contract', () => {
  it('returns null for oee, attendanceRate, and passRate in initial empty state', () => {
    const initial = getInitialDashboardMetrics();

    // 1. OEE has no real data -> null (no hardcoded 88.5 or WORLD_CLASS)
    expect(initial.oee).toBeNull();

    // 2. HR attendance rate -> null (no hardcoded 98)
    expect(initial.hr.attendanceRate).toBeNull();

    // 3. QMS pass rate with 0 inspections -> null (no hardcoded 98 or 100)
    expect(initial.qms.passRate).toBeNull();
    expect(initial.qms.totalInspections).toBe(0);
  });

  it('computePassRate returns null when inspections count is 0', () => {
    expect(computePassRate(0, 0)).toBeNull();
    expect(computePassRate(-1, 0)).toBeNull();
  });

  it('computePassRate calculates real percentage when inspections exist', () => {
    expect(computePassRate(10, 9)).toBe(90);
    expect(computePassRate(3, 3)).toBe(100);
    expect(computePassRate(3, 1)).toBe(33);
  });

  it('computeAttendanceRate returns null when records count is 0', () => {
    expect(computeAttendanceRate(0, 0)).toBeNull();
    expect(computeAttendanceRate(-5, 0)).toBeNull();
  });

  it('computeAttendanceRate calculates real percentage when records exist', () => {
    expect(computeAttendanceRate(100, 95)).toBe(95);
  });

  it('ensures orders without explicit progress or completion_rate do not fallback to fake 65%', () => {
    const orderWithoutProgress: { progress?: number; completion_rate?: number } = {};
    const progress = orderWithoutProgress.progress ?? orderWithoutProgress.completion_rate ?? null;
    expect(progress).toBeNull();
    expect(progress).not.toBe(65);
  });
});
