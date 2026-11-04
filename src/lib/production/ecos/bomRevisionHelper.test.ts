import { describe, expect, it } from 'vitest';
import {
  formatEcoNumber,
  getNextRevision,
  isEffectiveDateReached,
  pinProductionOrderBomRev
} from './bomRevisionHelper';

describe('bomRevisionHelper', () => {
  describe('getNextRevision', () => {
    it('defaults to A when null or invalid', () => {
      expect(getNextRevision(null)).toBe('A');
      expect(getNextRevision('')).toBe('A');
      expect(getNextRevision('123')).toBe('A');
    });

    it('advances single letters correctly', () => {
      expect(getNextRevision('A')).toBe('B');
      expect(getNextRevision('B')).toBe('C');
      expect(getNextRevision('Y')).toBe('Z');
    });

    it('rolls over from Z to AA and advances multi-letters', () => {
      expect(getNextRevision('Z')).toBe('AA');
      expect(getNextRevision('AA')).toBe('AB');
      expect(getNextRevision('AZ')).toBe('BA');
      expect(getNextRevision('ZZ')).toBe('AAA');
    });
  });

  describe('pinProductionOrderBomRev', () => {
    it('uses explicit revision if provided', () => {
      expect(pinProductionOrderBomRev({ explicitRev: 'C' })).toBe('C');
      expect(pinProductionOrderBomRev({ bom: { current_rev: 'A' }, explicitRev: 'B' })).toBe('B');
    });

    it('uses BOM current_rev if no explicit revision is provided', () => {
      expect(pinProductionOrderBomRev({ bom: { current_rev: 'B' } })).toBe('B');
    });

    it('defaults to A if both are missing', () => {
      expect(pinProductionOrderBomRev({ bom: null })).toBe('A');
      expect(pinProductionOrderBomRev({ bom: { current_rev: '' } })).toBe('A');
    });
  });

  describe('formatEcoNumber', () => {
    it('formats ECO number with 4-digit sequence and KST date', () => {
      const fixedDate = new Date('2026-11-20T00:00:00Z');
      const num = formatEcoNumber(4, fixedDate);
      expect(num).toBe('ECO-202611-0004');
    });

    it('ensures minimum sequence 1', () => {
      const fixedDate = new Date('2026-11-20T00:00:00Z');
      expect(formatEcoNumber(0, fixedDate)).toBe('ECO-202611-0001');
    });
  });

  describe('isEffectiveDateReached', () => {
    it('returns true when current KST date is greater than or equal to effective date', () => {
      expect(isEffectiveDateReached('2026-11-20', '2026-11-20')).toBe(true);
      expect(isEffectiveDateReached('2026-11-20', '2026-11-21')).toBe(true);
    });

    it('returns false when current KST date is before effective date', () => {
      expect(isEffectiveDateReached('2026-11-20', '2026-11-19')).toBe(false);
    });

    it('handles empty input gracefully', () => {
      expect(isEffectiveDateReached('')).toBe(false);
    });
  });
});
