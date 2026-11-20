import type { EcoStatus } from './types';

// EFFECTIVE 는 applyEffectiveEcos 배치만 만든다(BOM 자재 반영과 함께). 손으로 바꾸는 전이는 없다.
export const ECO_TRANSITIONS: Record<EcoStatus, readonly EcoStatus[]> = {
  DRAFT: ['REVIEW'],
  REVIEW: ['APPROVED', 'REJECTED'],
  APPROVED: [],
  EFFECTIVE: [],
  REJECTED: ['DRAFT'],
};

type EcoTransitionCode = 'ECO_STATE_INVALID' | 'ECO_SELF_APPROVAL' | 'ECO_NOT_FOUND';

const MESSAGES: Record<EcoTransitionCode, string> = {
  ECO_STATE_INVALID: '현재 상태에서는 이 단계로 바꿀 수 없습니다.',
  ECO_SELF_APPROVAL: '요청자 본인은 승인할 수 없습니다. 다른 담당자가 승인해야 합니다.',
  ECO_NOT_FOUND: '해당 ECO 문서를 찾을 수 없습니다.',
};

export class EcoTransitionError extends Error {
  readonly code: EcoTransitionCode;
  readonly status: 403 | 404 | 409;
  constructor(code: EcoTransitionCode, status: 403 | 404 | 409) {
    super(MESSAGES[code]);
    this.name = 'EcoTransitionError';
    this.code = code;
    this.status = status;
  }
}

export function assertEcoTransition(p: { from: EcoStatus; to: EcoStatus; actorUid: string; createdBy?: string | null }): void {
  if (!(ECO_TRANSITIONS[p.from] ?? []).includes(p.to)) throw new EcoTransitionError('ECO_STATE_INVALID', 409);
  if (p.to === 'APPROVED' && p.createdBy && p.createdBy === p.actorUid) {
    throw new EcoTransitionError('ECO_SELF_APPROVAL', 403);
  }
}
