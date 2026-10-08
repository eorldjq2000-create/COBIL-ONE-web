import { describe, expect, it } from 'vitest';
import {
  nextMonth,
  lastDayOfMonth,
  serviceMonthIndex,
  monthlyDepreciation,
  type ScheduleAssetInput,
} from './schedule';
import { calculateDepreciation } from '@/lib/finance/depreciationCalculator';

describe('src/lib/finance/fixedAssets/schedule', () => {
  it('nextMonth and lastDayOfMonth handle year boundaries and leap years', () => {
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(nextMonth('2027-01')).toBe('2027-02');

    expect(lastDayOfMonth('2026-12')).toBe('2026-12-31');
    expect(lastDayOfMonth('2027-01')).toBe('2027-01-31');
    expect(lastDayOfMonth('2024-02')).toBe('2024-02-29'); // 윤년
    expect(lastDayOfMonth('2025-02')).toBe('2025-02-28'); // 평년
  });

  it('serviceMonthIndex calculates month diff and rejects earlier months', () => {
    expect(serviceMonthIndex('2026-01', '2026-01')).toBe(0);
    expect(serviceMonthIndex('2026-01', '2026-12')).toBe(11);
    expect(serviceMonthIndex('2026-01', '2027-01')).toBe(12);
    expect(() => serviceMonthIndex('2026-05', '2026-04')).toThrow();
  });

  it('straight-line 1 year, 3 years, 50 years with exact final month cap (sum == cost - residual)', () => {
    // 1년
    const asset1: ScheduleAssetInput = {
      cost: 1200000,
      residual_value: 0,
      useful_life_years: 1,
      method: 'STRAIGHT_LINE',
      acquired_at: '2026-01-01',
    };
    let sum1 = 0;
    let ym = '2026-01';
    for (let i = 0; i < 12; i++) {
      const res = monthlyDepreciation(asset1, ym);
      sum1 += res.amount;
      ym = nextMonth(ym);
    }
    expect(sum1).toBe(1200000);
    expect(monthlyDepreciation(asset1, ym).amount).toBe(0);

    // 3년 (나누어 떨어지지 않는 원가: 1,000,000원 / 36개월)
    const asset3: ScheduleAssetInput = {
      cost: 1000000,
      residual_value: 0,
      useful_life_years: 3,
      method: 'STRAIGHT_LINE',
      acquired_at: '2026-01-01',
    };
    let sum3 = 0;
    ym = '2026-01';
    for (let i = 0; i < 36; i++) {
      const res = monthlyDepreciation(asset3, ym);
      sum3 += res.amount;
      ym = nextMonth(ym);
    }
    expect(sum3).toBe(1000000);
    expect(monthlyDepreciation(asset3, ym).amount).toBe(0);

    // 50년 (600개월, 잔존가 5,000,000원)
    const asset50: ScheduleAssetInput = {
      cost: 65000000,
      residual_value: 5000000,
      useful_life_years: 50,
      method: 'STRAIGHT_LINE',
      acquired_at: '2026-01-01',
    };
    let sum50 = 0;
    ym = '2026-01';
    for (let i = 0; i < 600; i++) {
      const res = monthlyDepreciation(asset50, ym);
      sum50 += res.amount;
      ym = nextMonth(ym);
    }
    expect(sum50).toBe(60000000);
    expect(monthlyDepreciation(asset50, ym).amount).toBe(0);
  });

  it('declining balance with residual 0 leaves 1,000 KRW at the end of useful life', () => {
    const asset: ScheduleAssetInput = {
      cost: 10000000,
      residual_value: 0,
      useful_life_years: 5,
      method: 'DECLINING_BALANCE',
      acquired_at: '2026-01-01',
    };

    let totalDep = 0;
    let ym = '2026-01';
    for (let i = 0; i < 60; i++) {
      const res = monthlyDepreciation(asset, ym);
      totalDep += res.amount;
      ym = nextMonth(ym);
    }
    // 5년 후 남은 장부가는 정확히 1,000원
    expect(asset.cost - totalDep).toBe(1000);
    // 그 다음 달은 상각액 0
    expect(monthlyDepreciation(asset, ym).amount).toBe(0);
  });

  it('declining balance 12-month sum exactly equals annual depreciation (12th month absorbs remainder)', () => {
    const asset: ScheduleAssetInput = {
      cost: 20000000,
      residual_value: 0,
      useful_life_years: 5,
      method: 'DECLINING_BALANCE',
      acquired_at: '2026-01-01',
    };

    // 1년차
    const expectedYear1 = calculateDepreciation({
      cost: 20000000,
      salvage: 0,
      life: 5,
      currentYear: 1,
      bookValuePrev: 20000000,
      method: 'DECLINING_BALANCE',
    }).depreciationAmount;

    let year1Sum = 0;
    let ym = '2026-01';
    for (let i = 0; i < 12; i++) {
      const res = monthlyDepreciation(asset, ym);
      year1Sum += res.amount;
      ym = nextMonth(ym);
    }
    expect(year1Sum).toBe(expectedYear1);

    // 2년차
    const bookValuePrev2 = 20000000 - year1Sum;
    const expectedYear2 = calculateDepreciation({
      cost: 20000000,
      salvage: 0,
      life: 5,
      currentYear: 2,
      bookValuePrev: bookValuePrev2,
      method: 'DECLINING_BALANCE',
    }).depreciationAmount;

    let year2Sum = 0;
    for (let i = 0; i < 12; i++) {
      const res = monthlyDepreciation(asset, ym);
      year2Sum += res.amount;
      ym = nextMonth(ym);
    }
    expect(year2Sum).toBe(expectedYear2);
  });
});
