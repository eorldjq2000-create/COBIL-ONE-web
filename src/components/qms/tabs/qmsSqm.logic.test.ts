import { describe, it, expect } from 'vitest';
import { gradeTone, summarize } from './qmsSqm.logic';

describe('qmsSqm.logic', () => {
  describe('gradeTone', () => {
    it('returns emerald classes for grade A', () => {
      const tone = gradeTone('A');
      expect(tone).toContain('emerald');
    });

    it('returns blue classes for grade B', () => {
      const tone = gradeTone('B');
      expect(tone).toContain('blue');
    });

    it('returns amber classes for grade C', () => {
      const tone = gradeTone('C');
      expect(tone).toContain('amber');
    });

    it('returns rose classes for grade D', () => {
      const tone = gradeTone('D');
      expect(tone).toContain('rose');
    });

    it('returns neutral fallback for unknown grade', () => {
      const tone = gradeTone('UNKNOWN');
      expect(tone).toContain('neutral');
    });
  });

  describe('summarize', () => {
    it('handles empty list correctly', () => {
      const summary = summarize([]);
      expect(summary.totalSuppliers).toBe(0);
      expect(summary.gradeCounts).toEqual({ A: 0, B: 0, C: 0, D: 0 });
      expect(summary.orderBlockCount).toBe(0);
    });

    it('aggregates grades and order block counts accurately', () => {
      const suppliers = [
        { qualityGrade: 'A', orderBlockRecommended: false },
        { qualityGrade: 'A', orderBlockRecommended: false },
        { qualityGrade: 'B', orderBlockRecommended: false },
        { qualityGrade: 'C', orderBlockRecommended: false },
        { qualityGrade: 'D', orderBlockRecommended: true },
        { qualityGrade: 'D', orderBlockRecommended: true },
      ];
      const summary = summarize(suppliers);
      expect(summary.totalSuppliers).toBe(6);
      expect(summary.gradeCounts.A).toBe(2);
      expect(summary.gradeCounts.B).toBe(1);
      expect(summary.gradeCounts.C).toBe(1);
      expect(summary.gradeCounts.D).toBe(2);
      expect(summary.A).toBe(2);
      expect(summary.B).toBe(1);
      expect(summary.C).toBe(1);
      expect(summary.D).toBe(2);
      expect(summary.orderBlockCount).toBe(2);
    });
  });
});
