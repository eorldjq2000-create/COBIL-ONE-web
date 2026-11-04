import { describe, it, expect } from 'vitest';
import {
  canSampleTransition,
  assertSampleTransition,
  getAvailableSampleTransitions,
  InvalidSampleTransitionError,
} from './transitions';

describe('Sample State Transitions FSM', () => {
  it('REQUESTED에서는 SHIPPED 또는 CLOSED로 전이 가능하다', () => {
    expect(canSampleTransition('REQUESTED', 'SHIPPED')).toBe(true);
    expect(canSampleTransition('REQUESTED', 'CLOSED')).toBe(true);
    expect(canSampleTransition('REQUESTED', 'RETURNED')).toBe(false);
  });

  it('SHIPPED에서는 RETURNED 또는 CLOSED로 전이 가능하다', () => {
    expect(canSampleTransition('SHIPPED', 'RETURNED')).toBe(true);
    expect(canSampleTransition('SHIPPED', 'CLOSED')).toBe(true);
    expect(canSampleTransition('SHIPPED', 'REQUESTED')).toBe(false);
  });

  it('RETURNED에서는 CLOSED로만 전이 가능하다', () => {
    expect(canSampleTransition('RETURNED', 'CLOSED')).toBe(true);
    expect(canSampleTransition('RETURNED', 'SHIPPED')).toBe(false);
  });

  it('CLOSED는 최종 상태로 다른 상태로 전이 불가하다', () => {
    expect(canSampleTransition('CLOSED', 'REQUESTED')).toBe(false);
    expect(canSampleTransition('CLOSED', 'SHIPPED')).toBe(false);
    expect(canSampleTransition('CLOSED', 'RETURNED')).toBe(false);
  });

  it('동일 상태로의 전이는 멱등하게 허용된다', () => {
    expect(canSampleTransition('REQUESTED', 'REQUESTED')).toBe(true);
    expect(canSampleTransition('SHIPPED', 'SHIPPED')).toBe(true);
    expect(() => assertSampleTransition('SHIPPED', 'SHIPPED')).not.toThrow();
  });

  it('잘못된 전이 시 InvalidSampleTransitionError를 던진다', () => {
    expect(() => assertSampleTransition('REQUESTED', 'RETURNED')).toThrow(InvalidSampleTransitionError);
  });

  it('getAvailableSampleTransitions가 올바른 목록을 반환한다', () => {
    expect(getAvailableSampleTransitions('REQUESTED')).toEqual(['SHIPPED', 'CLOSED']);
    expect(getAvailableSampleTransitions('SHIPPED')).toEqual(['RETURNED', 'CLOSED']);
    expect(getAvailableSampleTransitions('RETURNED')).toEqual(['CLOSED']);
    expect(getAvailableSampleTransitions('CLOSED')).toEqual([]);
  });
});
