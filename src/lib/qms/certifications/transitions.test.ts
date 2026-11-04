import { describe, it, expect } from 'vitest';
import {
  canTransitionCertification,
  assertCertificationTransition,
  getAllowedCertificationTransitions,
  InvalidCertificationTransitionError,
} from './transitions';

describe('Certification Transitions', () => {
  it('allows valid forward transitions from DRAFT', () => {
    expect(canTransitionCertification('DRAFT', 'ACTIVE')).toBe(true);
    expect(canTransitionCertification('DRAFT', 'CANCELLED')).toBe(true);
    expect(canTransitionCertification('DRAFT', 'EXPIRED')).toBe(false);
  });

  it('allows valid transitions from ACTIVE', () => {
    expect(canTransitionCertification('ACTIVE', 'AUDIT_PENDING')).toBe(true);
    expect(canTransitionCertification('ACTIVE', 'SUSPENDED')).toBe(true);
    expect(canTransitionCertification('ACTIVE', 'EXPIRED')).toBe(true);
    expect(canTransitionCertification('ACTIVE', 'REVOKED')).toBe(true);
    expect(canTransitionCertification('ACTIVE', 'DRAFT')).toBe(false);
  });

  it('allows idempotent self transitions', () => {
    expect(canTransitionCertification('ACTIVE', 'ACTIVE')).toBe(true);
    expect(() => assertCertificationTransition('ACTIVE', 'ACTIVE')).not.toThrow();
  });

  it('throws InvalidCertificationTransitionError on invalid transition', () => {
    expect(() => assertCertificationTransition('DRAFT', 'SUSPENDED')).toThrow(
      InvalidCertificationTransitionError
    );
  });

  it('treats REVOKED and CANCELLED as terminal states', () => {
    expect(getAllowedCertificationTransitions('REVOKED')).toEqual([]);
    expect(getAllowedCertificationTransitions('CANCELLED')).toEqual([]);
    expect(canTransitionCertification('REVOKED', 'ACTIVE')).toBe(false);
    expect(canTransitionCertification('CANCELLED', 'DRAFT')).toBe(false);
  });

  it('allows renewal from EXPIRED to ACTIVE', () => {
    expect(canTransitionCertification('EXPIRED', 'ACTIVE')).toBe(true);
    expect(canTransitionCertification('EXPIRED', 'REVOKED')).toBe(true);
    expect(canTransitionCertification('EXPIRED', 'DRAFT')).toBe(false);
  });
});
