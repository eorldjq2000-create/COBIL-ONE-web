import { describe, it, expect } from 'vitest';
import { canTransition, assertValidTransition, InvalidTicketTransitionError } from './ticketTransitions';

describe('ticketTransitions', () => {
  it('정상 전이 허용: RECEIVED -> ASSIGNED -> IN_REPAIR -> DONE -> CLOSED', () => {
    expect(canTransition('RECEIVED', 'ASSIGNED')).toBe(true);
    expect(canTransition('ASSIGNED', 'IN_REPAIR')).toBe(true);
    expect(canTransition('IN_REPAIR', 'IN_REPAIR')).toBe(true);
    expect(canTransition('IN_REPAIR', 'DONE')).toBe(true);
    expect(canTransition('DONE', 'CLOSED')).toBe(true);
  });

  it('취소 전이 허용: 진행 중 상태에서 CANCELLED로 변경 가능', () => {
    expect(canTransition('RECEIVED', 'CANCELLED')).toBe(true);
    expect(canTransition('ASSIGNED', 'CANCELLED')).toBe(true);
    expect(canTransition('IN_REPAIR', 'CANCELLED')).toBe(true);
    expect(canTransition('DONE', 'CANCELLED')).toBe(true);
  });

  it('종결 및 취소 상태는 최종 상태(전이 불가)', () => {
    expect(canTransition('CLOSED', 'IN_REPAIR')).toBe(false);
    expect(canTransition('CLOSED', 'CANCELLED')).toBe(false);
    expect(canTransition('CANCELLED', 'RECEIVED')).toBe(false);
  });

  it('잘못된 전이 시 assertValidTransition 예외 발생', () => {
    expect(() => assertValidTransition('RECEIVED', 'DONE')).toThrow(InvalidTicketTransitionError);
    expect(() => assertValidTransition('DONE', 'IN_REPAIR')).toThrow(InvalidTicketTransitionError);
    expect(() => assertValidTransition('CLOSED', 'ASSIGNED')).toThrow(InvalidTicketTransitionError);
  });
});
