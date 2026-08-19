export type StateDomain =
  | 'QMS_INSPECTION'
  | 'QMS_NCR'
  | 'QMS_CAPA'
  | 'SALES_OPPORTUNITY'
  | 'SALES_CONTRACT'
  | 'SALES_ESTIMATE'
  | 'INVENTORY_AUDIT';

export class InvalidStateTransitionError extends Error {
  public domain: StateDomain;
  public fromStatus: string;
  public toStatus: string;

  constructor(domain: StateDomain, fromStatus: string, toStatus: string, allowedNext: string[]) {
    super(
      `[${domain}] 잘못된 상태 전이 요청: '${fromStatus}' ➔ '${toStatus}'. 허용된 다음 상태: [${allowedNext.join(', ')}]`
    );
    this.name = 'InvalidStateTransitionError';
    this.domain = domain;
    this.fromStatus = fromStatus;
    this.toStatus = toStatus;
  }
}

// 도메인별 상태 전이 허용 매트릭스 (FSM)
export const STATE_TRANSITION_MAP: Record<StateDomain, Record<string, string[]>> = {
  QMS_INSPECTION: {
    DRAFT: ['PENDING_INSPECTION', 'CANCELLED'],
    PENDING_INSPECTION: ['INSPECTING', 'CANCELLED'],
    INSPECTING: ['PASS', 'FAIL', 'CONDITIONAL_PASS', 'CANCELLED'],
    CONDITIONAL_PASS: ['PASS', 'FAIL'],
    PASS: [], // 최종 상태
    FAIL: [], // 최종 상태 (NCR 생성 트리거)
    CANCELLED: [], // 최종 상태
  },
  QMS_NCR: {
    DRAFT: ['SUBMITTED', 'CANCELLED'],
    SUBMITTED: ['UNDER_REVIEW', 'CANCELLED'],
    UNDER_REVIEW: ['APPROVED', 'REJECTED'],
    REJECTED: ['DRAFT', 'CLOSED'],
    APPROVED: ['DISPOSITION_IN_PROGRESS'],
    DISPOSITION_IN_PROGRESS: ['CLOSED'],
    CLOSED: [], // 최종 상태
    CANCELLED: [], // 최종 상태
  },
  QMS_CAPA: {
    DRAFT: ['ISSUED', 'CANCELLED'],
    ISSUED: ['ROOT_CAUSE_ANALYSIS', 'CANCELLED'],
    ROOT_CAUSE_ANALYSIS: ['ACTION_PLANNING'],
    ACTION_PLANNING: ['IMPLEMENTING'],
    IMPLEMENTING: ['VERIFYING'],
    VERIFYING: ['CLOSED', 'REOPENED'],
    REOPENED: ['ROOT_CAUSE_ANALYSIS', 'ACTION_PLANNING'],
    CLOSED: [], // 최종 상태
    CANCELLED: [], // 최종 상태
  },
  SALES_OPPORTUNITY: {
    LEAD: ['QUALIFIED', 'LOST'],
    QUALIFIED: ['PROPOSAL', 'LOST'],
    PROPOSAL: ['NEGOTIATION', 'LOST'],
    NEGOTIATION: ['WON', 'LOST'],
    WON: [], // 최종 상태
    LOST: ['LEAD'], // 재기회화 허용
  },
  SALES_CONTRACT: {
    DRAFT: ['PENDING_REVIEW', 'CANCELLED'],
    PENDING_REVIEW: ['SIGNED', 'REJECTED', 'DRAFT'],
    REJECTED: ['DRAFT', 'CANCELLED'],
    SIGNED: ['ACTIVE'],
    ACTIVE: ['EXPIRED', 'TERMINATED'],
    EXPIRED: [],
    TERMINATED: [],
    CANCELLED: [],
  },
  SALES_ESTIMATE: {
    DRAFT: ['SUBMITTED', 'CANCELLED'],
    SUBMITTED: ['ACCEPTED', 'REJECTED', 'EXPIRED'],
    ACCEPTED: ['CONTRACTED'],
    REJECTED: ['DRAFT', 'CANCELLED'],
    EXPIRED: ['DRAFT'],
    CONTRACTED: [],
    CANCELLED: [],
  },
  INVENTORY_AUDIT: {
    DRAFT: ['IN_PROGRESS', 'CANCELLED'],
    IN_PROGRESS: ['PENDING_APPROVAL', 'COMPLETED', 'CANCELLED'],
    PENDING_APPROVAL: ['COMPLETED', 'REJECTED'],
    REJECTED: ['IN_PROGRESS', 'CANCELLED'],
    COMPLETED: [],
    CANCELLED: [],
  },
};

/**
 * 상태 전이가 유효한지 검증하고, 유효하지 않으면 예외를 던집니다.
 */
export function assertTransition(domain: StateDomain, currentStatus: string, nextStatus: string): void {
  // 동일 상태로의 전이는 멱등성 보장 차원에서 허용
  if (currentStatus === nextStatus) {
    return;
  }

  const domainRules = STATE_TRANSITION_MAP[domain];
  if (!domainRules) {
    throw new Error(`알 수 없는 상태 도메인입니다: ${domain}`);
  }

  const allowedNext = domainRules[currentStatus] || [];
  if (!allowedNext.includes(nextStatus)) {
    throw new InvalidStateTransitionError(domain, currentStatus, nextStatus, allowedNext);
  }
}

/**
 * 상태 전이 가능 여부를 boolean으로 확인합니다.
 */
export function canTransition(domain: StateDomain, currentStatus: string, nextStatus: string): boolean {
  if (currentStatus === nextStatus) return true;
  const domainRules = STATE_TRANSITION_MAP[domain];
  if (!domainRules) return false;
  const allowedNext = domainRules[currentStatus] || [];
  return allowedNext.includes(nextStatus);
}

/**
 * 현재 상태에서 전이 가능한 다음 상태 목록을 조회합니다.
 */
export function getAvailableTransitions(domain: StateDomain, currentStatus: string): string[] {
  const domainRules = STATE_TRANSITION_MAP[domain];
  if (!domainRules) return [];
  return domainRules[currentStatus] || [];
}
