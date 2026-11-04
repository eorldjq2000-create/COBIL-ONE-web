import type { ProjectStatus } from './projectTypes';

export const ALLOWED_PROJECT_TRANSITIONS: Record<ProjectStatus, readonly ProjectStatus[]> = {
  PLANNING: ['IN_PROGRESS', 'CANCELLED'],
  IN_PROGRESS: ['ON_HOLD', 'COMPLETED', 'CANCELLED'],
  ON_HOLD: ['IN_PROGRESS', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

export function canTransitionProjectStatus(
  from: ProjectStatus,
  to: ProjectStatus
): boolean {
  if (from === to) return false;
  const allowed = ALLOWED_PROJECT_TRANSITIONS[from];
  return Array.isArray(allowed) && allowed.includes(to);
}

export interface TransitionValidationResult {
  ok: boolean;
  reason?: string;
}

export function validateProjectTransition(
  from: ProjectStatus,
  to: ProjectStatus
): TransitionValidationResult {
  if (from === to) {
    return { ok: false, reason: '동일한 상태로 변경할 수 없습니다.' };
  }
  if (!ALLOWED_PROJECT_TRANSITIONS[from]) {
    return { ok: false, reason: '유효하지 않은 현재 상태입니다.' };
  }
  if (!canTransitionProjectStatus(from, to)) {
    return {
      ok: false,
      reason: `'${from}' 상태에서 '${to}' 상태로 전이할 수 없습니다.`,
    };
  }
  return { ok: true };
}
