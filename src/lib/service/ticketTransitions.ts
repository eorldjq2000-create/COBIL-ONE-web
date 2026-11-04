import { ServiceTicketStatus } from './types';

export class InvalidTicketTransitionError extends Error {
  public readonly fromStatus: ServiceTicketStatus;
  public readonly toStatus: ServiceTicketStatus;

  constructor(fromStatus: ServiceTicketStatus, toStatus: ServiceTicketStatus) {
    super(`상태를 ${fromStatus}에서 ${toStatus}(으)로 변경할 수 없습니다.`);
    this.name = 'InvalidTicketTransitionError';
    this.fromStatus = fromStatus;
    this.toStatus = toStatus;
  }
}

const ALLOWED_TRANSITIONS: Record<ServiceTicketStatus, ReadonlySet<ServiceTicketStatus>> = {
  RECEIVED: new Set(['ASSIGNED', 'CANCELLED']),
  ASSIGNED: new Set(['IN_REPAIR', 'CANCELLED']),
  IN_REPAIR: new Set(['IN_REPAIR', 'DONE', 'CANCELLED']),
  DONE: new Set(['CLOSED', 'CANCELLED']),
  CLOSED: new Set([]),
  CANCELLED: new Set([]),
};

export function canTransition(
  fromStatus: ServiceTicketStatus,
  toStatus: ServiceTicketStatus
): boolean {
  if (fromStatus === toStatus && fromStatus !== 'IN_REPAIR') {
    return false;
  }
  const allowed = ALLOWED_TRANSITIONS[fromStatus];
  return allowed ? allowed.has(toStatus) : false;
}

export function assertValidTransition(
  fromStatus: ServiceTicketStatus,
  toStatus: ServiceTicketStatus
): void {
  if (!canTransition(fromStatus, toStatus)) {
    throw new InvalidTicketTransitionError(fromStatus, toStatus);
  }
}
