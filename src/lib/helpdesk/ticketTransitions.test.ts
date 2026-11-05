import { describe, it, expect } from 'vitest';
import {
  canTransitionTicket,
  assertValidTransition,
  ALLOWED_TRANSITIONS,
} from './ticketTransitions';

describe('ticketTransitions', () => {
  it('allows same-status transitions (idempotent) except CLOSED and CANCELLED', () => {
    expect(canTransitionTicket('OPEN', 'OPEN')).toBe(true);
    expect(canTransitionTicket('IN_PROGRESS', 'IN_PROGRESS')).toBe(true);
  });

  it('forbids CLOSED or CANCELLED re-entry even to same status', () => {
    expect(canTransitionTicket('CLOSED', 'CLOSED')).toBe(false);
    expect(canTransitionTicket('CANCELLED', 'CANCELLED')).toBe(false);
    expect(() => assertValidTransition('CLOSED', 'CLOSED')).toThrow();
    expect(() => assertValidTransition('CANCELLED', 'CANCELLED')).toThrow();
  });

  it('allows valid progressive lifecycle transitions', () => {
    expect(canTransitionTicket('OPEN', 'ASSIGNED')).toBe(true);
    expect(canTransitionTicket('ASSIGNED', 'IN_PROGRESS')).toBe(true);
    expect(canTransitionTicket('IN_PROGRESS', 'RESOLVED')).toBe(true);
    expect(canTransitionTicket('RESOLVED', 'CLOSED')).toBe(true);
  });

  it('allows reopening from resolved and reassignment', () => {
    expect(canTransitionTicket('RESOLVED', 'REOPENED')).toBe(true);
    expect(canTransitionTicket('REOPENED', 'IN_PROGRESS')).toBe(true);
    expect(canTransitionTicket('IN_PROGRESS', 'ASSIGNED')).toBe(true);
  });

  it('allows cancellation from early states', () => {
    expect(canTransitionTicket('OPEN', 'CANCELLED')).toBe(true);
    expect(canTransitionTicket('ASSIGNED', 'CANCELLED')).toBe(true);
    expect(canTransitionTicket('IN_PROGRESS', 'CANCELLED')).toBe(true);
  });

  it('forbids invalid transitions', () => {
    expect(canTransitionTicket('OPEN', 'CLOSED')).toBe(false);
    expect(canTransitionTicket('CLOSED', 'OPEN')).toBe(false);
    expect(canTransitionTicket('CANCELLED', 'IN_PROGRESS')).toBe(false);
  });

  it('assertValidTransition throws on invalid transition', () => {
    expect(() => assertValidTransition('CLOSED', 'OPEN')).toThrow(
      '유효하지 않은 티켓 상태 전이입니다'
    );
    expect(() => assertValidTransition('OPEN', 'ASSIGNED')).not.toThrow();
  });
});
