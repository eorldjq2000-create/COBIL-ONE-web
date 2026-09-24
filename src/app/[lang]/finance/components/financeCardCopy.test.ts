import { describe, it, expect } from 'vitest';
import { marginVerdict, expenseHealth } from './financeCardCopy';

describe('financeCardCopy', () => {
  describe('marginVerdict', () => {
    it('evaluates [40] -> above', () => {
      expect(marginVerdict([40])).toBe('above');
    });

    it('evaluates [34.9] -> below', () => {
      expect(marginVerdict([34.9])).toBe('below');
    });

    it('evaluates [] -> below', () => {
      expect(marginVerdict([])).toBe('below');
    });
  });

  describe('expenseHealth', () => {
    it('evaluates (0, 0) -> healthy', () => {
      expect(expenseHealth(0, 0)).toBe('healthy');
    });

    it('evaluates (100, 50) -> healthy', () => {
      expect(expenseHealth(100, 50)).toBe('healthy');
    });

    it('evaluates (100, 70) -> warning', () => {
      expect(expenseHealth(100, 70)).toBe('warning');
    });

    it('evaluates (100, 95) -> critical', () => {
      expect(expenseHealth(100, 95)).toBe('critical');
    });

    it('evaluates (100, 60) -> warning (boundary)', () => {
      expect(expenseHealth(100, 60)).toBe('warning');
    });
  });
});
