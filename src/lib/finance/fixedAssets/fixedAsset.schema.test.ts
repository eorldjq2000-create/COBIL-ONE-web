import { describe, expect, it } from 'vitest';
import {
  CreateFixedAssetSchema,
  DisposeFixedAssetSchema,
  RunDepreciationSchema,
  assertDepStartAligned,
  assertMonthFormat,
} from './fixedAsset.schema';

describe('src/lib/finance/fixedAssets/fixedAsset.schema', () => {
  const baseValidInput = {
    name: '업무용 노트북 맥북프로',
    category: '전산장비',
    acquired_at: '2026-01-15',
    dep_start_month: '2026-01',
    cost: 3000000,
    residual_value: 0,
    useful_life_years: 5,
    method: 'STRAIGHT_LINE' as const,
    opening_accumulated: 0,
  };

  it('valid input parses successfully with defaults', () => {
    const parsed = CreateFixedAssetSchema.parse(baseValidInput);
    expect(parsed.asset_account_code).toBe('212');
    expect(parsed.cost).toBe(3000000);
    expect(parsed.residual_value).toBe(0);
  });

  it('rejects invalid cost variants (0, negative, float, 1e21, string, NaN, boolean)', () => {
    const invalidCosts = [0, -100, 100.5, 1e21, '100', NaN, true];
    for (const cost of invalidCosts) {
      expect(() => {
        CreateFixedAssetSchema.parse({ ...baseValidInput, cost });
      }).toThrow();
    }
  });

  it('rejects residual_value >= cost', () => {
    expect(() => {
      CreateFixedAssetSchema.parse({ ...baseValidInput, cost: 1000, residual_value: 1000 });
    }).toThrow();

    expect(() => {
      CreateFixedAssetSchema.parse({ ...baseValidInput, cost: 1000, residual_value: 1001 });
    }).toThrow();
  });

  it('rejects invalid month formats ("2026-13", "2026-00", "2026-1")', () => {
    const invalidMonths = ['2026-13', '2026-00', '2026-1', '2026/05', 'invalid'];
    for (const dep_start_month of invalidMonths) {
      expect(() => {
        CreateFixedAssetSchema.parse({ ...baseValidInput, dep_start_month });
      }).toThrow();
      expect(() => {
        assertMonthFormat(dep_start_month);
      }).toThrow();
    }
  });

  it('rejects dep_start_month earlier than acquired_at month', () => {
    expect(() => {
      CreateFixedAssetSchema.parse({
        ...baseValidInput,
        acquired_at: '2026-05-10',
        dep_start_month: '2026-04',
      });
    }).toThrow();
  });

  it('rejects declining balance with opening accumulated not on year boundary', () => {
    expect(() => {
      CreateFixedAssetSchema.parse({
        ...baseValidInput,
        method: 'DECLINING_BALANCE',
        acquired_at: '2025-01-10',
        dep_start_month: '2025-06', // 5개월 차이 (연도 경계 아님)
        opening_accumulated: 500000,
      });
    }).toThrow();
  });

  it('accepts declining balance with opening accumulated on exact year boundary', () => {
    const parsed = CreateFixedAssetSchema.parse({
      ...baseValidInput,
      method: 'DECLINING_BALANCE',
      acquired_at: '2025-01-10',
      dep_start_month: '2026-01', // 정확히 12개월 (1년 경계)
      opening_accumulated: 1000000,
    });
    expect(parsed.opening_accumulated).toBe(1000000);
  });

  it('assertDepStartAligned unit validation', () => {
    expect(() => assertDepStartAligned('2025-01', '2024-12')).toThrow();
    expect(() => assertDepStartAligned('2025-01', '2025-05')).toThrow();
    expect(() => assertDepStartAligned('2025-01', '2026-01')).not.toThrow();
    expect(() => assertDepStartAligned('2025-01', '2027-01')).not.toThrow();
  });

  it('DisposeFixedAssetSchema validates disposed_at and disposal_proceeds', () => {
    expect(() =>
      DisposeFixedAssetSchema.parse({
        disposed_at: '2026-10-08',
        disposal_proceeds: 500000,
      })
    ).not.toThrow();

    expect(() =>
      DisposeFixedAssetSchema.parse({
        disposed_at: '2026-13-01',
        disposal_proceeds: 500000,
      })
    ).toThrow();

    expect(() =>
      DisposeFixedAssetSchema.parse({
        disposed_at: '2026-10-08',
        disposal_proceeds: -1,
      })
    ).toThrow();
  });

  it('RunDepreciationSchema validates month format', () => {
    expect(() => RunDepreciationSchema.parse({ month: '2026-10' })).not.toThrow();
    expect(() => RunDepreciationSchema.parse({ month: '2026-13' })).toThrow();
  });
});
