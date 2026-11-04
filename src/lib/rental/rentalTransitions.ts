import type { RentalStatus } from './types';

export const ALLOWED_RENTAL_TRANSITIONS: Record<RentalStatus, readonly RentalStatus[]> = {
  DRAFT: ['ACTIVE', 'TERMINATED'],
  ACTIVE: ['RETURN_REQUESTED', 'TERMINATED'],
  RETURN_REQUESTED: ['RETURNED', 'ACTIVE'],
  RETURNED: [],
  TERMINATED: [],
};

export class InvalidRentalTransitionError extends Error {
  readonly from: RentalStatus;
  readonly to: RentalStatus;

  constructor(from: RentalStatus, to: RentalStatus) {
    super(`상태 전이 불가: ${from} -> ${to}`);
    this.name = 'InvalidRentalTransitionError';
    this.from = from;
    this.to = to;
  }
}

export function isValidRentalTransition(
  from: RentalStatus,
  to: RentalStatus
): boolean {
  if (from === to) return false;
  const allowed = ALLOWED_RENTAL_TRANSITIONS[from];
  if (!allowed) return false;
  return allowed.includes(to);
}

export function assertValidRentalTransition(
  from: RentalStatus,
  to: RentalStatus
): void {
  if (!isValidRentalTransition(from, to)) {
    throw new InvalidRentalTransitionError(from, to);
  }
}
