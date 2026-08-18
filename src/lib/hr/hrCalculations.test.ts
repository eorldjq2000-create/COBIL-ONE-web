import { describe, expect, it } from 'vitest';
import { calculateHolidayPay } from './holidayPayCalculator';
import { calculateWbsLaborCost } from './wbsEngine';

describe('hr/holidayPayCalculator', () => {
  it('calculates normal weekday pay without holiday allowance', () => {
    const res = calculateHolidayPay({
      baseHourlyRate: 10000,
      workHours: 8,
      isHoliday: false,
    });

    expect(res.basePay).toBe(80000);
    expect(res.holidayAllowance).toBe(0);
    expect(res.nightAllowance).toBe(0);
    expect(res.totalPay).toBe(80000);
  });

  it('calculates weekday pay with night overtime hours', () => {
    const res = calculateHolidayPay({
      baseHourlyRate: 10000,
      workHours: 8,
      isHoliday: false,
      nightHours: 2,
    });

    expect(res.basePay).toBe(80000);
    expect(res.nightAllowance).toBe(10000); // 10000 * 2 * 0.5
    expect(res.totalPay).toBe(90000);
  });

  it('calculates holiday pay within 8 hours at 150%', () => {
    const res = calculateHolidayPay({
      baseHourlyRate: 10000,
      workHours: 8,
      isHoliday: true,
    });

    // 8 * 10000 * 1.5 = 120,000
    expect(res.totalPay).toBe(120000);
    expect(res.holidayAllowance).toBe(40000);
  });

  it('calculates holiday overtime over 8 hours at 200%', () => {
    const res = calculateHolidayPay({
      baseHourlyRate: 10000,
      workHours: 10,
      isHoliday: true,
      nightHours: 2,
    });

    // Normal 8 hours holiday: 8 * 10000 * 1.5 = 120,000
    // Overtime 2 hours holiday: 2 * 10000 * 2.0 = 40,000
    // Night 2 hours: 2 * 10000 * 0.5 = 10,000
    // Total = 170,000
    expect(res.totalPay).toBe(170000);
    expect(res.multiplierText).toContain('8h초과');
  });
});

describe('hr/wbsEngine', () => {
  it('calculates project task labor costs correctly', () => {
    const tasks = [
      {
        task_id: 'TASK-1',
        task_name: 'Frontend Development',
        project_code: 'PRJ-01',
        assigned_emp_id: 'EMP-01',
        logged_hours: 40,
        hourly_rate: 35000,
      },
      {
        task_id: 'TASK-2',
        task_name: 'Database Architecture',
        project_code: 'PRJ-01',
        assigned_emp_id: 'EMP-02',
        logged_hours: 20,
        hourly_rate: 50000,
      },
    ];

    const results = calculateWbsLaborCost(tasks);
    expect(results).toHaveLength(2);
    expect(results[0].total_labor_cost).toBe(1400000); // 40 * 35,000
    expect(results[1].total_labor_cost).toBe(1000000); // 20 * 50,000
  });

  it('returns empty array when given empty tasks', () => {
    expect(calculateWbsLaborCost([])).toEqual([]);
  });
});
