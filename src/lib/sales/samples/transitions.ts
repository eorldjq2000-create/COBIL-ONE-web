import { SampleStatus } from './types';

export class InvalidSampleTransitionError extends Error {
  public fromStatus: SampleStatus;
  public toStatus: SampleStatus;
  public allowedNext: SampleStatus[];

  constructor(fromStatus: SampleStatus, toStatus: SampleStatus, allowedNext: SampleStatus[]) {
    super(
      `[SAMPLE] 잘못된 샘플 상태 전이: '${fromStatus}' ➔ '${toStatus}'. 허용된 상태: [${allowedNext.join(', ')}]`
    );
    this.name = 'InvalidSampleTransitionError';
    this.fromStatus = fromStatus;
    this.toStatus = toStatus;
    this.allowedNext = allowedNext;
  }
}

export const SAMPLE_TRANSITION_MAP: Record<SampleStatus, SampleStatus[]> = {
  DRAFT: ['REQUESTED'],
  REQUESTED: ['SHIPPED', 'CLOSED'],
  SHIPPED: ['RETURNED', 'CLOSED'],
  RETURNED: ['CLOSED'],
  CLOSED: [],
};

export function canSampleTransition(currentStatus: SampleStatus, nextStatus: SampleStatus): boolean {
  if (currentStatus === nextStatus) return true;
  const allowed = SAMPLE_TRANSITION_MAP[currentStatus] || [];
  return allowed.includes(nextStatus);
}

export function assertSampleTransition(currentStatus: SampleStatus, nextStatus: SampleStatus): void {
  if (currentStatus === nextStatus) return;
  const allowed = SAMPLE_TRANSITION_MAP[currentStatus] || [];
  if (!allowed.includes(nextStatus)) {
    throw new InvalidSampleTransitionError(currentStatus, nextStatus, allowed);
  }
}

export function getAvailableSampleTransitions(currentStatus: SampleStatus): SampleStatus[] {
  return SAMPLE_TRANSITION_MAP[currentStatus] || [];
}
