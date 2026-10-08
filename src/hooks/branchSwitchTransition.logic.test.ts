import { describe, it, expect } from 'vitest';
import {
  nextConfirmed,
  shouldPurgeOnSwitch,
} from './branchSwitchTransition.logic';

describe('branchSwitchTransition.logic', () => {
  describe('nextConfirmed', () => {
    it('sets initial confirmed state', () => {
      expect(nextConfirmed(undefined, 'off')).toBe('off');
      expect(nextConfirmed(undefined, 'on')).toBe('on');
    });

    it('maintains previous state when state is unknown or undefined', () => {
      expect(nextConfirmed('off', 'unknown')).toBe('off');
      expect(nextConfirmed('on', 'unknown')).toBe('on');
      expect(nextConfirmed(undefined, 'unknown')).toBe(undefined);
      expect(nextConfirmed('off', undefined)).toBe('off');
    });

    it('updates confirmed state when changing between off and on', () => {
      expect(nextConfirmed('off', 'on')).toBe('on');
      expect(nextConfirmed('on', 'off')).toBe('off');
    });
  });

  describe('shouldPurgeOnSwitch (SPEC §6 8 cases)', () => {
    it('case 1: (없음 -> on) = false', () => {
      expect(shouldPurgeOnSwitch(undefined, 'on', false, false)).toBe(false);
    });

    it('case 2: (off -> on, 지점직원) = true', () => {
      expect(shouldPurgeOnSwitch('off', 'on', false, false)).toBe(true);
    });

    it('case 3: (off -> on, 전사) = false', () => {
      expect(shouldPurgeOnSwitch('off', 'on', true, false)).toBe(false);
    });

    it('case 4: (off -> on, 이미 정리) = false', () => {
      expect(shouldPurgeOnSwitch('off', 'on', false, true)).toBe(false);
    });

    it('case 5: (on -> off) = false', () => {
      expect(shouldPurgeOnSwitch('on', 'off', false, false)).toBe(false);
    });

    it('case 6: (on -> on) = false', () => {
      expect(shouldPurgeOnSwitch('on', 'on', false, false)).toBe(false);
    });

    it('case 7: (off -> unknown -> on) = true (unknown preserves prev)', () => {
      const prev1 = nextConfirmed(undefined, 'off'); // 'off'
      const prev2 = nextConfirmed(prev1, 'unknown'); // still 'off'
      expect(shouldPurgeOnSwitch(prev2, 'on', false, false)).toBe(true);
    });

    it('case 8: (unknown -> on) = false', () => {
      const prev = nextConfirmed(undefined, 'unknown'); // undefined
      expect(shouldPurgeOnSwitch(prev, 'on', false, false)).toBe(false);
    });
  });
});
