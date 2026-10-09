import { describe, it, expect } from 'vitest';
import { palletsFor, summarizeWarehouse, wouldExceed } from './palletCapacity';

describe('palletCapacity', () => {
  describe('palletsFor', () => {
    it('returns null when unitsPerPallet is invalid or missing', () => {
      expect(palletsFor(100, undefined)).toBeNull();
      expect(palletsFor(100, null)).toBeNull();
      expect(palletsFor(100, 0)).toBeNull();
      expect(palletsFor(100, -5)).toBeNull();
      expect(palletsFor(100, 1.5)).toBeNull();
      expect(palletsFor(100, NaN)).toBeNull();
    });

    it('returns 0 when qty is 0 or negative', () => {
      expect(palletsFor(0, 50)).toBe(0);
      expect(palletsFor(-10, 50)).toBe(0);
      expect(palletsFor(null, 50)).toBe(0);
      expect(palletsFor(undefined, 50)).toBe(0);
    });

    it('calculates ceil(qty / unitsPerPallet) correctly', () => {
      expect(palletsFor(50, 50)).toBe(1);
      expect(palletsFor(51, 50)).toBe(2);
      expect(palletsFor(1, 50)).toBe(1);
      expect(palletsFor(100, 50)).toBe(2);
      expect(palletsFor(101, 50)).toBe(3);
    });
  });

  describe('summarizeWarehouse', () => {
    it('excludes deleted items and tracks missing units_per_pallet count', () => {
      const items = [
        { quantity: 100, units_per_pallet: 50, is_deleted: false }, // 2 pallets
        { quantity: 30, units_per_pallet: 10, is_deleted: false },  // 3 pallets
        { quantity: 200, units_per_pallet: 50, is_deleted: true },  // deleted -> ignored
        { quantity: 40, units_per_pallet: null, is_deleted: false }, // missing upp
        { quantity: 15, units_per_pallet: undefined, is_deleted: false }, // missing upp
        { quantity: 50, units_per_pallet: 0, is_deleted: false },   // invalid upp -> missing
      ];

      const summary = summarizeWarehouse(items);
      expect(summary.usedPallets).toBe(5);
      expect(summary.missingCount).toBe(3);
    });

    it('handles empty or null item list', () => {
      expect(summarizeWarehouse([])).toEqual({ usedPallets: 0, missingCount: 0 });
      expect(summarizeWarehouse(null)).toEqual({ usedPallets: 0, missingCount: 0 });
    });
  });

  describe('wouldExceed', () => {
    it('returns false when capacity is missing, 0, or negative', () => {
      expect(wouldExceed({ capacity: undefined, used: 10, incoming: 5 })).toBe(false);
      expect(wouldExceed({ capacity: null, used: 10, incoming: 5 })).toBe(false);
      expect(wouldExceed({ capacity: 0, used: 10, incoming: 5 })).toBe(false);
      expect(wouldExceed({ capacity: -1, used: 10, incoming: 5 })).toBe(false);
    });

    it('returns false when capacity is not exceeded, including boundary (exactly full)', () => {
      // under capacity
      expect(wouldExceed({ capacity: 100, used: 50, incoming: 40 })).toBe(false);
      // exactly full: used + incoming === capacity -> false (초과 아님)
      expect(wouldExceed({ capacity: 100, used: 60, incoming: 40 })).toBe(false);
      expect(wouldExceed({ capacity: 100, used: 100, incoming: 0 })).toBe(false);
    });

    it('returns true when used + incoming exceeds capacity', () => {
      expect(wouldExceed({ capacity: 100, used: 60, incoming: 41 })).toBe(true);
      expect(wouldExceed({ capacity: 100, used: 101, incoming: 0 })).toBe(true);
    });
  });
});
