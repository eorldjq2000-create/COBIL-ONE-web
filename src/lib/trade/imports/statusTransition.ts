import type { ImportShipmentStatus } from './types';

export const IMPORT_STATUS_SEQUENCE: ImportShipmentStatus[] = [
  'ORDERED',
  'SHIPPED',
  'ARRIVED',
  'CLEARED',
  'RECEIVED',
  'CLOSED',
];

export const ALLOWED_STATUS_TRANSITIONS: Record<ImportShipmentStatus, ImportShipmentStatus[]> = {
  ORDERED: ['ORDERED', 'SHIPPED'],
  SHIPPED: ['SHIPPED', 'ARRIVED'],
  ARRIVED: ['ARRIVED', 'CLEARED'],
  CLEARED: ['CLEARED', 'RECEIVED'],
  RECEIVED: ['RECEIVED', 'CLOSED'],
  CLOSED: ['CLOSED'],
};

export class InvalidStatusTransitionError extends Error {
  readonly status = 400;
  readonly code = 'INVALID_STATUS_TRANSITION';
  readonly from: ImportShipmentStatus;
  readonly to: ImportShipmentStatus;

  constructor(from: ImportShipmentStatus, to: ImportShipmentStatus) {
    super(`상태 변경이 불가능합니다: ${from} -> ${to}`);
    this.name = 'InvalidStatusTransitionError';
    this.from = from;
    this.to = to;
  }
}

export function canTransitionImportStatus(
  current: ImportShipmentStatus,
  next: ImportShipmentStatus
): boolean {
  if (current === next) return true;
  const allowed = ALLOWED_STATUS_TRANSITIONS[current] || [];
  return allowed.includes(next);
}

export function assertValidImportTransition(
  current: ImportShipmentStatus,
  next: ImportShipmentStatus
): void {
  if (!canTransitionImportStatus(current, next)) {
    throw new InvalidStatusTransitionError(current, next);
  }
}
