import { describe, expect, it } from 'vitest';
import { COMWEL_DAILY_WORK_2026 } from './forms/COMWEL_DAILY_WORK_2026';
import { buildDailyWorkRows } from './dailyWorkRows';
import { validateFiling } from './validateFiling';

describe('dailyWorkRows (D21)', () => {
  it('보충 입력이 없을 때 기본값을 자동 생성하지 않으며 validateFiling 시 REQUIRED 오류 발생', () => {
    const workers = [{ uid: 'w1', name: '김일용' }];
    const rows = buildDailyWorkRows(COMWEL_DAILY_WORK_2026, {
      workers,
      period: '2026-03',
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].uid).toBe('w1');
    expect(rows[0].employee_name).toBe('김일용');
    expect(rows[0].resident_no).toBe('');
    expect(rows[0].period_month).toBe('2026-03');
    // 복사 또는 기본값(0일 등)이 없어야 함
    expect(rows[0].work_days).toBe('');
    expect(rows[0].work_hours).toBe('');
    expect(rows[0].monthly_wage).toBe('');

    const res = validateFiling(COMWEL_DAILY_WORK_2026, rows, { skipRrn: true });
    expect(res.errors.some((e) => e.field === 'work_days' && e.code === 'REQUIRED')).toBe(true);
    expect(res.errors.some((e) => e.field === 'work_hours' && e.code === 'REQUIRED')).toBe(true);
    expect(res.errors.some((e) => e.field === 'monthly_wage' && e.code === 'REQUIRED')).toBe(true);
  });

  it('보충 입력이 주어지면 해당 값으로 정확히 행 구성', () => {
    const workers = [{ uid: 'w1', name: '김일용' }];
    const rows = buildDailyWorkRows(COMWEL_DAILY_WORK_2026, {
      workers,
      period: '2026-03',
      supplements: {
        w1: {
          work_days: 15,
          work_hours: 120,
          monthly_wage: 2500000,
          job_code: '101',
        },
      },
    });

    expect(rows[0].work_days).toBe(15);
    expect(rows[0].work_hours).toBe(120);
    expect(rows[0].monthly_wage).toBe(2500000);
    expect(rows[0].job_code).toBe('101');

    const res = validateFiling(COMWEL_DAILY_WORK_2026, rows, { skipRrn: true });
    expect(res.errors).toEqual([]);
  });

  it('excludedUids에 포함된 일용근로자는 제외됨', () => {
    const workers = [
      { uid: 'w1', name: '김일용' },
      { uid: 'w2', name: '박일용' },
    ];
    const rows = buildDailyWorkRows(COMWEL_DAILY_WORK_2026, {
      workers,
      period: '2026-03',
      excludedUids: ['w2'],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].uid).toBe('w1');
  });
});
