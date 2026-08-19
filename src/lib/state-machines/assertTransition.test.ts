import { describe, it, expect } from 'vitest';
import {
  assertTransition,
  canTransition,
  getAvailableTransitions,
  InvalidStateTransitionError,
} from './assertTransition';

describe('assertTransition - State Machine Guard', () => {
  it('동일 상태로의 전이는 멱등하게 통과한다', () => {
    expect(() => assertTransition('QMS_INSPECTION', 'DRAFT', 'DRAFT')).not.toThrow();
    expect(canTransition('QMS_INSPECTION', 'DRAFT', 'DRAFT')).toBe(true);
  });

  it('올바른 순서의 상태 전이는 정상 통과한다', () => {
    // QMS 검사 전이 흐름: DRAFT -> PENDING_INSPECTION -> INSPECTING -> PASS
    expect(() => assertTransition('QMS_INSPECTION', 'DRAFT', 'PENDING_INSPECTION')).not.toThrow();
    expect(() => assertTransition('QMS_INSPECTION', 'PENDING_INSPECTION', 'INSPECTING')).not.toThrow();
    expect(() => assertTransition('QMS_INSPECTION', 'INSPECTING', 'PASS')).not.toThrow();
    expect(() => assertTransition('QMS_INSPECTION', 'INSPECTING', 'FAIL')).not.toThrow();
  });

  it('허용되지 않은 역방향 또는 건너뛰기 전이는 InvalidStateTransitionError를 던진다', () => {
    // PASS(최종)에서 DRAFT로 전이 시도
    expect(() => assertTransition('QMS_INSPECTION', 'PASS', 'DRAFT')).toThrow(InvalidStateTransitionError);

    // DRAFT에서 바로 PASS로 건너뛰기 시도
    expect(() => assertTransition('QMS_INSPECTION', 'DRAFT', 'PASS')).toThrow(
      /잘못된 상태 전이 요청: 'DRAFT' ➔ 'PASS'/
    );
  });

  it('NCR 상태 머신 정상/비정상 전이 검증', () => {
    // DRAFT -> SUBMITTED -> UNDER_REVIEW -> APPROVED -> DISPOSITION_IN_PROGRESS -> CLOSED
    expect(canTransition('QMS_NCR', 'DRAFT', 'SUBMITTED')).toBe(true);
    expect(canTransition('QMS_NCR', 'SUBMITTED', 'UNDER_REVIEW')).toBe(true);
    expect(canTransition('QMS_NCR', 'UNDER_REVIEW', 'APPROVED')).toBe(true);
    expect(canTransition('QMS_NCR', 'APPROVED', 'DISPOSITION_IN_PROGRESS')).toBe(true);
    expect(canTransition('QMS_NCR', 'DISPOSITION_IN_PROGRESS', 'CLOSED')).toBe(true);

    // CLOSED(최종)에서 변경 불가
    expect(canTransition('QMS_NCR', 'CLOSED', 'APPROVED')).toBe(false);
  });

  it('getAvailableTransitions가 올바른 다음 가능 상태 목록을 반환한다', () => {
    const nextStates = getAvailableTransitions('SALES_OPPORTUNITY', 'QUALIFIED');
    expect(nextStates).toEqual(['PROPOSAL', 'LOST']);

    const finalStates = getAvailableTransitions('SALES_OPPORTUNITY', 'WON');
    expect(finalStates).toEqual([]);
  });

  it('알 수 없는 도메인 입력 시 Error를 던진다', () => {
    expect(() => assertTransition('UNKNOWN_DOMAIN' as any, 'DRAFT', 'COMPLETED')).toThrow(
      '알 수 없는 상태 도메인입니다'
    );
  });
});
