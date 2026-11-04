import {
  RiskAssessmentStatus,
  InspectionStatus,
  IncidentStatus,
  ReviewStatus,
} from './types';

export const ALLOWED_RISK_TRANSITIONS: Record<RiskAssessmentStatus, RiskAssessmentStatus[]> = {
  DRAFT: ['ASSESSED', 'ACTION_REQUIRED'],
  ASSESSED: ['ACTION_REQUIRED', 'CLOSED'],
  ACTION_REQUIRED: ['IMPROVED', 'ASSESSED'],
  IMPROVED: ['CLOSED', 'ACTION_REQUIRED'],
  CLOSED: ['DRAFT', 'ASSESSED'],
};

export const ALLOWED_INSPECTION_TRANSITIONS: Record<InspectionStatus, InspectionStatus[]> = {
  SCHEDULED: ['COMPLETED', 'ACTION_PENDING'],
  COMPLETED: ['ACTION_PENDING'],
  ACTION_PENDING: ['ACTION_RESOLVED'],
  ACTION_RESOLVED: ['COMPLETED'],
};

export const ALLOWED_INCIDENT_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  REPORTED: ['INVESTIGATING'],
  INVESTIGATING: ['ACTION_IN_PROGRESS', 'RESOLVED'],
  ACTION_IN_PROGRESS: ['RESOLVED'],
  RESOLVED: ['CLOSED', 'INVESTIGATING'],
  CLOSED: [],
};

export const ALLOWED_REVIEW_TRANSITIONS: Record<ReviewStatus, ReviewStatus[]> = {
  DRAFT: ['SUBMITTED', 'SIGNED'],
  SUBMITTED: ['APPROVED', 'SIGNED', 'DRAFT'],
  APPROVED: ['SIGNED'],
  SIGNED: [],
};

export function canTransitionRisk(from: RiskAssessmentStatus, to: RiskAssessmentStatus): boolean {
  if (from === to) return true;
  const allowed = ALLOWED_RISK_TRANSITIONS[from];
  return Array.isArray(allowed) && allowed.includes(to);
}

export function canTransitionInspection(from: InspectionStatus, to: InspectionStatus): boolean {
  if (from === to) return true;
  const allowed = ALLOWED_INSPECTION_TRANSITIONS[from];
  return Array.isArray(allowed) && allowed.includes(to);
}

export function canTransitionIncident(from: IncidentStatus, to: IncidentStatus): boolean {
  if (from === to) return true;
  const allowed = ALLOWED_INCIDENT_TRANSITIONS[from];
  return Array.isArray(allowed) && allowed.includes(to);
}

export function canTransitionReview(from: ReviewStatus, to: ReviewStatus): boolean {
  if (from === to) return true;
  const allowed = ALLOWED_REVIEW_TRANSITIONS[from];
  return Array.isArray(allowed) && allowed.includes(to);
}

export class InvalidTransitionError extends Error {
  readonly status = 400;
  readonly code = 'INVALID_TRANSITION';
  readonly from: string;
  readonly to: string;

  constructor(entityName: string, from: string, to: string) {
    super(`${entityName} 상태를 ${from}에서 ${to}(으)로 변경할 수 없습니다.`);
    this.name = 'InvalidTransitionError';
    this.from = from;
    this.to = to;
  }
}

export function assertValidRiskTransition(from: RiskAssessmentStatus, to: RiskAssessmentStatus): void {
  if (!canTransitionRisk(from, to)) {
    throw new InvalidTransitionError('위험성 평가', from, to);
  }
}

export function assertValidInspectionTransition(from: InspectionStatus, to: InspectionStatus): void {
  if (!canTransitionInspection(from, to)) {
    throw new InvalidTransitionError('안전점검', from, to);
  }
}

export function assertValidIncidentTransition(from: IncidentStatus, to: IncidentStatus): void {
  if (!canTransitionIncident(from, to)) {
    throw new InvalidTransitionError('사고 보고', from, to);
  }
}

export function assertValidReviewTransition(from: ReviewStatus, to: ReviewStatus): void {
  if (!canTransitionReview(from, to)) {
    throw new InvalidTransitionError('반기 점검', from, to);
  }
}
