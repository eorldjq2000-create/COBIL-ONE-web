import { describe, it, expect } from 'vitest';
import {
  isValidRentalTransition,
  assertValidRentalTransition,
  InvalidRentalTransitionError,
  ALLOWED_RENTAL_TRANSITIONS,
} from './rentalTransitions';
import type { RentalStatus } from './types';

describe('rentalTransitions pure function tests', () => {
  it('allows valid transitions from DRAFT', () => {
    expect(isValidRentalTransition('DRAFT', 'ACTIVE')).toBe(true);
    expect(isValidRentalTransition('DRAFT', 'TERMINATED')).toBe(true);
    expect(isValidRentalTransition('DRAFT', 'RETURNED')).toBe(false);
  });

  it('allows valid transitions from ACTIVE', () => {
    expect(isValidRentalTransition('ACTIVE', 'RETURN_REQUESTED')).toBe(true);
    expect(isValidRentalTransition('ACTIVE', 'TERMINATED')).toBe(true);
    expect(isValidRentalTransition('ACTIVE', 'DRAFT')).toBe(false);
    expect(isValidRentalTransition('ACTIVE', 'RETURNED')).toBe(false);
  });

  it('allows valid transitions from RETURN_REQUESTED', () => {
    expect(isValidRentalTransition('RETURN_REQUESTED', 'RETURNED')).toBe(true);
    expect(isValidRentalTransition('RETURN_REQUESTED', 'ACTIVE')).toBe(true);
    expect(isValidRentalTransition('RETURN_REQUESTED', 'DRAFT')).toBe(false);
  });

  it('blocks transitions from terminal states RETURNED and TERMINATED', () => {
    const statuses: RentalStatus[] = [
      'DRAFT',
      'ACTIVE',
      'RETURN_REQUESTED',
      'RETURNED',
      'TERMINATED',
    ];

    statuses.forEach((st) => {
      expect(isValidRentalTransition('RETURNED', st)).toBe(false);
      expect(isValidRentalTransition('TERMINATED', st)).toBe(false);
    });
  });

  it('blocks transition to self', () => {
    expect(isValidRentalTransition('ACTIVE', 'ACTIVE')).toBe(false);
    expect(isValidRentalTransition('DRAFT', 'DRAFT')).toBe(false);
  });

  it('assertValidRentalTransition throws InvalidRentalTransitionError on invalid transition', () => {
    expect(() => assertValidRentalTransition('DRAFT', 'RETURNED')).toThrow(
      InvalidRentalTransitionError
    );
    expect(() => assertValidRentalTransition('DRAFT', 'ACTIVE')).not.toThrow();
  });
});
