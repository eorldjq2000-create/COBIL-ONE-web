import { describe, it, expect } from 'vitest';
import {
  canTransitionRisk,
  canTransitionInspection,
  canTransitionIncident,
  canTransitionReview,
  assertValidRiskTransition,
  assertValidInspectionTransition,
  assertValidIncidentTransition,
  assertValidReviewTransition,
  InvalidTransitionError,
} from './transitions';

describe('EHS State Transitions Pure Functions', () => {
  describe('Risk Assessment Transitions', () => {
    it('allows valid risk transitions', () => {
      expect(canTransitionRisk('DRAFT', 'ASSESSED')).toBe(true);
      expect(canTransitionRisk('ASSESSED', 'ACTION_REQUIRED')).toBe(true);
      expect(canTransitionRisk('ACTION_REQUIRED', 'IMPROVED')).toBe(true);
      expect(canTransitionRisk('IMPROVED', 'CLOSED')).toBe(true);
      expect(canTransitionRisk('CLOSED', 'ASSESSED')).toBe(true);
    });

    it('blocks invalid risk transitions', () => {
      expect(canTransitionRisk('DRAFT', 'CLOSED')).toBe(false);
      expect(canTransitionRisk('ACTION_REQUIRED', 'CLOSED')).toBe(false);
      expect(() => assertValidRiskTransition('DRAFT', 'CLOSED')).toThrow(InvalidTransitionError);
    });
  });

  describe('Safety Inspection Transitions', () => {
    it('allows valid inspection transitions', () => {
      expect(canTransitionInspection('SCHEDULED', 'COMPLETED')).toBe(true);
      expect(canTransitionInspection('SCHEDULED', 'ACTION_PENDING')).toBe(true);
      expect(canTransitionInspection('ACTION_PENDING', 'ACTION_RESOLVED')).toBe(true);
    });

    it('blocks invalid inspection transitions', () => {
      expect(canTransitionInspection('SCHEDULED', 'ACTION_RESOLVED')).toBe(false);
      expect(() => assertValidInspectionTransition('SCHEDULED', 'ACTION_RESOLVED')).toThrow(InvalidTransitionError);
    });
  });

  describe('Incident Transitions', () => {
    it('allows valid incident transitions', () => {
      expect(canTransitionIncident('REPORTED', 'INVESTIGATING')).toBe(true);
      expect(canTransitionIncident('INVESTIGATING', 'ACTION_IN_PROGRESS')).toBe(true);
      expect(canTransitionIncident('ACTION_IN_PROGRESS', 'RESOLVED')).toBe(true);
      expect(canTransitionIncident('RESOLVED', 'CLOSED')).toBe(true);
    });

    it('blocks closed incident transition', () => {
      expect(canTransitionIncident('CLOSED', 'REPORTED')).toBe(false);
      expect(() => assertValidIncidentTransition('CLOSED', 'REPORTED')).toThrow(InvalidTransitionError);
    });
  });

  describe('Review Transitions', () => {
    it('allows valid review transitions', () => {
      expect(canTransitionReview('DRAFT', 'SUBMITTED')).toBe(true);
      expect(canTransitionReview('DRAFT', 'SIGNED')).toBe(true);
      expect(canTransitionReview('SUBMITTED', 'APPROVED')).toBe(true);
      expect(canTransitionReview('APPROVED', 'SIGNED')).toBe(true);
    });

    it('blocks transition once signed', () => {
      expect(canTransitionReview('SIGNED', 'DRAFT')).toBe(false);
      expect(() => assertValidReviewTransition('SIGNED', 'DRAFT')).toThrow(InvalidTransitionError);
    });
  });
});
