import { describe, it, expect } from 'vitest';
import {
  summarize,
  filterAssets,
  validateForm,
  nextRunMonth,
  canDispose,
  type FixedAssetItem,
} from './fixedAssetRegister.logic';

describe('fixedAssetRegister.logic', () => {
  describe('summarize', () => {
    it('빈 목록 요약 시 0 반환', () => {
      const summary = summarize([]);
      expect(summary.totalCost).toBe(0);
      expect(summary.totalAccumulated).toBe(0);
      expect(summary.totalBookValue).toBe(0);
      expect(summary.activeCount).toBe(0);
      expect(summary.disposedCount).toBe(0);
    });

    it('전부 처분 상태 자산만 있을 때 올바르게 집계', () => {
      const assets: FixedAssetItem[] = [
        { id: '1', name: 'A', acquired_at: '2024-01-01', cost: 5000, residual_value: 0, useful_life_years: 5, method: 'STRAIGHT_LINE', accumulated_depreciation: 5000, book_value: 0, status: 'DISPOSED' },
        { id: '2', name: 'B', acquired_at: '2024-01-01', cost: 2000, residual_value: 0, useful_life_years: 3, method: 'STRAIGHT_LINE', accumulated_depreciation: 1500, book_value: 500, status: 'DISPOSED' },
      ];
      const summary = summarize(assets);
      expect(summary.totalCost).toBe(7000);
      expect(summary.totalAccumulated).toBe(6500);
      expect(summary.totalBookValue).toBe(500);
      expect(summary.activeCount).toBe(0);
      expect(summary.disposedCount).toBe(2);
    });
  });

  describe('filterAssets', () => {
    const assets: FixedAssetItem[] = [
      { id: '1', asset_no: 'FA-001', name: '측정기', category: '기계', acquired_at: '2026-01-01', cost: 1000, residual_value: 0, useful_life_years: 5, method: 'STRAIGHT_LINE', status: 'ACTIVE', memo: '공장' },
      { id: '2', asset_no: 'FA-002', name: 'PC', category: '비품', acquired_at: '2026-02-01', cost: 100, residual_value: 0, useful_life_years: 3, method: 'STRAIGHT_LINE', status: 'FULLY_DEPRECIATED' },
      { id: '3', asset_no: 'FA-003', name: '트럭', category: '차량', acquired_at: '2025-01-01', cost: 3000, residual_value: 100, useful_life_years: 5, method: 'STRAIGHT_LINE', status: 'DISPOSED' },
    ];

    it('대소문자·공백 질의 필터링', () => {
      expect(filterAssets(assets, { q: '  fa-001  ' })).toHaveLength(1);
      expect(filterAssets(assets, { q: '측정기' })).toHaveLength(1);
      expect(filterAssets(assets, { q: '공장' })).toHaveLength(1);
      expect(filterAssets(assets, { q: 'UNKNOWN' })).toHaveLength(0);
    });

    it('상태별 필터링', () => {
      expect(filterAssets(assets, { status: 'ACTIVE' })).toHaveLength(1);
      expect(filterAssets(assets, { status: 'ALL' })).toHaveLength(3);
    });
  });

  describe('validateForm', () => {
    const valid = { name: '복합기', category: '비품', acquired_at: '2026-01-15', cost: 3000, residual_value: 0, useful_life_years: 5, method: 'STRAIGHT_LINE' as const, opening_accumulated: 0 };

    it('비용 0·음수·문자열·소수 거부', () => {
      expect(validateForm({ ...valid, cost: 0 }).success).toBe(false);
      expect(validateForm({ ...valid, cost: -50 }).success).toBe(false);
      expect(validateForm({ ...valid, cost: '3000' as unknown as number }).success).toBe(false);
      expect(validateForm({ ...valid, cost: 3000.5 }).success).toBe(false);
    });

    it('잔존>=원가 거부', () => {
      expect(validateForm({ ...valid, cost: 3000, residual_value: 3000 }).success).toBe(false);
      expect(validateForm({ ...valid, cost: 3000, residual_value: 3500 }).success).toBe(false);
    });

    it('정률+중간 시작월 거부', () => {
      const res = validateForm({ ...valid, method: 'DECLINING_BALANCE', dep_start_month: '2026-05', opening_accumulated: 500 });
      expect(res.success).toBe(false);
      expect(res.errors.dep_start_month).toBeDefined();
    });

    it('날짜 2026-02-30 거부', () => {
      const res = validateForm({ ...valid, acquired_at: '2026-02-30' });
      expect(res.success).toBe(false);
      expect(res.errors.acquired_at).toBeDefined();
    });

    it('정상 폼 데이터 통과', () => {
      expect(validateForm(valid).success).toBe(true);
    });
  });

  describe('nextRunMonth', () => {
    it('미상각·최근 상각·미래 상각월 판정', () => {
      const unDep: FixedAssetItem[] = [{ id: '1', name: 'A', acquired_at: '2026-01-10', dep_start_month: '2026-02', cost: 1000, residual_value: 0, useful_life_years: 5, method: 'STRAIGHT_LINE', status: 'ACTIVE', last_dep_month: null }];
      expect(nextRunMonth(unDep, '2026-05')).toBe('2026-02');

      const recentDep: FixedAssetItem[] = [{ id: '1', name: 'A', acquired_at: '2026-01-10', cost: 1000, residual_value: 0, useful_life_years: 5, method: 'STRAIGHT_LINE', status: 'ACTIVE', last_dep_month: '2026-02' }];
      expect(nextRunMonth(recentDep, '2026-05')).toBe('2026-03');

      const futureDep: FixedAssetItem[] = [{ id: '1', name: 'A', acquired_at: '2026-01-10', cost: 1000, residual_value: 0, useful_life_years: 5, method: 'STRAIGHT_LINE', status: 'ACTIVE', last_dep_month: '2026-04' }];
      expect(nextRunMonth(futureDep, '2026-04')).toBeNull();

      expect(nextRunMonth([], '2026-05')).toBeNull();
    });
  });

  describe('canDispose', () => {
    it('상태별 처분 가능 여부 확인', () => {
      expect(canDispose({ status: 'ACTIVE' })).toBe(true);
      expect(canDispose({ status: 'FULLY_DEPRECIATED' })).toBe(true);
      expect(canDispose({ status: 'DISPOSED' })).toBe(false);
      expect(canDispose({ status: 'ACTIVE', is_deleted: true })).toBe(false);
      expect(canDispose(null)).toBe(false);
    });
  });
});
