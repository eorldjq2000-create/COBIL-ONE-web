import { HelpdeskStatus } from './types';

export const ALLOWED_TRANSITIONS: Record<HelpdeskStatus, readonly HelpdeskStatus[]> = {
  OPEN: ['ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED'],
  ASSIGNED: ['ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED'],
  IN_PROGRESS: ['IN_PROGRESS', 'RESOLVED', 'ASSIGNED', 'CANCELLED'],
  RESOLVED: ['CLOSED', 'REOPENED'],
  REOPENED: ['ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CANCELLED'],
  CLOSED: [],
  CANCELLED: [],
};

export function canTransitionTicket(
  current: HelpdeskStatus,
  next: HelpdeskStatus
): boolean {
  if (current === 'CLOSED' || current === 'CANCELLED') return false;
  if (current === next) return true;
  const allowed = ALLOWED_TRANSITIONS[current] || [];
  return allowed.includes(next);
}

export function assertValidTransition(
  current: HelpdeskStatus,
  next: HelpdeskStatus
): void {
  if (!canTransitionTicket(current, next)) {
    const err: any = new Error(
      `유효하지 않은 티켓 상태 전이입니다: ${current} -> ${next}`
    );
    if (current === 'CLOSED') {
      err.code = 'ALREADY_CLOSED';
      err.status = 409;
    }
    throw err;
  }
}
