import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { mapOverviewToDailyTrend } from './useAnalyticsData';

describe('useAnalyticsData tests and static assertions', () => {
  it('mapOverviewToDailyTrend calculates running totals correctly and labels days', () => {
    const daily = [
      { date: '2026-10-01', sales: 500000, expenses: 200000 },
      { date: '2026-10-02', sales: 300000, expenses: 100000 },
      { date: '2026-10-03', sales: 200000, expenses: 150000 },
    ];

    const currentDay = 3;
    const result = mapOverviewToDailyTrend(daily, currentDay, (k) => k);

    expect(result).toHaveLength(3);
    // Day 1
    expect(result[0].day).toBe('1일');
    expect(result[0].revenue).toBe(500000);
    expect(result[0].expense).toBe(200000);

    // Day 2
    expect(result[1].day).toBe('2일');
    expect(result[1].revenue).toBe(800000);
    expect(result[1].expense).toBe(300000);

    // Day 3 (today)
    expect(result[2].day).toBe('오늘');
    expect(result[2].revenue).toBe(1000000);
    expect(result[2].expense).toBe(450000);
  });

  it('mapOverviewToDailyTrend handles empty or missing daily input', () => {
    expect(mapOverviewToDailyTrend([], 1)).toEqual([]);
    expect(mapOverviewToDailyTrend(null as any, 1)).toEqual([]);
  });

  it('mapOverviewToDailyTrend handles string amounts from v2 response', () => {
    const daily = [
      { date: '2026-11-01', sales: '500000', expenses: '200000' },
      { date: '2026-11-02', sales: '300000', expenses: '100000' },
    ];
    const result = mapOverviewToDailyTrend(daily as any, 2, (k) => k);
    expect(result[0].revenue).toBe(500000);
    expect(result[1].revenue).toBe(800000);
    expect(result[1].expense).toBe(300000);
    expect(result[1].day).toBe('오늘');
  });

  it('guarantees 0 client-side collection(db calls in useAnalyticsData.ts (sec12-06 requirement)', () => {
    const filePath = path.resolve(__dirname, 'useAnalyticsData.ts');
    const content = fs.readFileSync(filePath, 'utf-8');

    expect(content).not.toContain('collection(db');
    expect(content).not.toContain('getDocs(');
    expect(content).toContain('/api/v2/analytics/overview');
  });

  it('guarantees t is removed from useEffect dependencies (D7 requirement)', () => {
    const filePath = path.resolve(__dirname, 'useAnalyticsData.ts');
    const content = fs.readFileSync(filePath, 'utf-8');

    expect(content).toContain('}, [company_code, isDemoMode, apiFetch]);');
    expect(content).not.toContain(', t]');
  });
});
