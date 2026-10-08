import { describe, it, expect } from 'vitest';
import {
  checklistRows,
  canEnable,
  reasonLabelKey,
  formatCount,
  type Checklist,
} from './branchIsolationSection.logic';

describe('branchIsolationSection.logic', () => {
  describe('checklistRows', () => {
    it('residual 0 -> ok is true, residual > 0 -> ok is false', () => {
      const mockZero: Checklist = {
        residual: { total: 0, byCollection: {} },
        companyWideStaff: [],
        orphan: { staff: 0, branchNames: 0 },
        hqListVersion: 'v1',
        ready: true,
      };
      const resZero = checklistRows(mockZero);
      expect(resZero.rows[0].ok).toBe(true);
      expect(resZero.rows[0].count).toBe(0);

      const mockNonZero: Checklist = {
        residual: { total: 1240, byCollection: { orders: 820, inventory: 420 } },
        companyWideStaff: [],
        orphan: { staff: 0, branchNames: 0 },
        hqListVersion: 'v1',
        ready: false,
      };
      const resNonZero = checklistRows(mockNonZero);
      expect(resNonZero.rows[0].ok).toBe(false);
      expect(resNonZero.rows[0].count).toBe(1240);
    });

    it('sorts top 3 residuals descending by count', () => {
      const mockChecklist: Checklist = {
        residual: {
          total: 1500,
          byCollection: {
            orders: 820,
            stockHistory: 300,
            vouchers: 120,
            production: 80,
            zeroDoc: 0,
          },
        },
        companyWideStaff: [],
        orphan: { staff: 0, branchNames: 0 },
        hqListVersion: 'v1',
        ready: false,
      };
      const res = checklistRows(mockChecklist);
      expect(res.topResiduals).toEqual([
        { name: 'orders', count: 820 },
        { name: 'stockHistory', count: 300 },
        { name: 'vouchers', count: 120 },
      ]);
    });

    it('orphan 0 and 1 handling', () => {
      const mockOrphanZero: Checklist = {
        residual: { total: 0, byCollection: {} },
        companyWideStaff: [],
        orphan: { staff: 0, branchNames: 0 },
        hqListVersion: 'v1',
        ready: true,
      };
      const resZero = checklistRows(mockOrphanZero);
      expect(resZero.rows[1].ok).toBe(true);
      expect(resZero.rows[1].count).toBe(0);

      const mockOrphanStaff1: Checklist = {
        residual: { total: 0, byCollection: {} },
        companyWideStaff: [],
        orphan: { staff: 1, branchNames: 0 },
        hqListVersion: 'v1',
        ready: false,
      };
      const resStaff1 = checklistRows(mockOrphanStaff1);
      expect(resStaff1.rows[1].ok).toBe(false);
      expect(resStaff1.rows[1].count).toBe(1);

      const mockOrphanBranch1: Checklist = {
        residual: { total: 0, byCollection: {} },
        companyWideStaff: [],
        orphan: { staff: 0, branchNames: 1 },
        hqListVersion: 'v1',
        ready: false,
      };
      const resBranch1 = checklistRows(mockOrphanBranch1);
      expect(resBranch1.rows[1].ok).toBe(false);
      expect(resBranch1.rows[1].count).toBe(1);
    });
  });

  describe('canEnable', () => {
    it('returns false when ready is true but confirmed is false', () => {
      expect(canEnable({ ready: true }, false)).toBe(false);
    });

    it('returns true when ready is true and confirmed is true', () => {
      expect(canEnable({ ready: true }, true)).toBe(true);
    });

    it('returns false when ready is false even if confirmed is true', () => {
      expect(canEnable({ ready: false }, true)).toBe(false);
    });

    it('returns false when checklist is missing', () => {
      expect(canEnable(null, true)).toBe(false);
    });
  });

  describe('reasonLabelKey (5 types)', () => {
    it('maps all 5 reasons correctly', () => {
      expect(reasonLabelKey('HQ')).toBe('본사 소속');
      expect(reasonLabelKey('ROLE')).toBe('관리자');
      expect(reasonLabelKey('RANK')).toBe('이사 이상');
      expect(reasonLabelKey('ALL_BRANCHES')).toBe('전 지점 권한');
      expect(reasonLabelKey('EXTRA_BRANCHES')).toBe('추가 열람 지점');
    });
  });

  describe('formatCount', () => {
    it('formats numbers with comma separator', () => {
      expect(formatCount(1240)).toBe('1,240');
      expect(formatCount(0)).toBe('0');
    });
  });
});
