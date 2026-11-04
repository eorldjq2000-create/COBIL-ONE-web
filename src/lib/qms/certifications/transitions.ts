import type { CertificationStatus } from './types';

export class InvalidCertificationTransitionError extends Error {
  public fromStatus: CertificationStatus;
  public toStatus: CertificationStatus;
  public allowedNext: CertificationStatus[];

  constructor(
    fromStatus: CertificationStatus,
    toStatus: CertificationStatus,
    allowedNext: CertificationStatus[]
  ) {
    super(
      `인증 상태 전이 오류: '${fromStatus}' -> '${toStatus}'. 허용된 상태: [${allowedNext.join(', ')}]`
    );
    this.name = 'InvalidCertificationTransitionError';
    this.fromStatus = fromStatus;
    this.toStatus = toStatus;
    this.allowedNext = allowedNext;
  }
}

export const CERTIFICATION_TRANSITION_MAP: Record<CertificationStatus, CertificationStatus[]> = {
  DRAFT: ['ACTIVE', 'CANCELLED'],
  ACTIVE: ['AUDIT_PENDING', 'SUSPENDED', 'EXPIRED', 'REVOKED', 'CANCELLED'],
  AUDIT_PENDING: ['ACTIVE', 'SUSPENDED', 'EXPIRED', 'REVOKED', 'CANCELLED'],
  SUSPENDED: ['ACTIVE', 'EXPIRED', 'REVOKED', 'CANCELLED'],
  EXPIRED: ['ACTIVE', 'REVOKED', 'CANCELLED'],
  REVOKED: [],
  CANCELLED: [],
};

export function canTransitionCertification(
  current: CertificationStatus,
  next: CertificationStatus
): boolean {
  if (current === next) return true;
  const allowed = CERTIFICATION_TRANSITION_MAP[current] || [];
  return allowed.includes(next);
}

export function assertCertificationTransition(
  current: CertificationStatus,
  next: CertificationStatus
): void {
  if (current === next) return;
  const allowed = CERTIFICATION_TRANSITION_MAP[current] || [];
  if (!allowed.includes(next)) {
    throw new InvalidCertificationTransitionError(current, next, allowed);
  }
}

export function getAllowedCertificationTransitions(
  current: CertificationStatus
): CertificationStatus[] {
  return CERTIFICATION_TRANSITION_MAP[current] || [];
}
