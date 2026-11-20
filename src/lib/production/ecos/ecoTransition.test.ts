import { describe, expect, it } from 'vitest';
import { assertEcoTransition, EcoTransitionError } from './ecoTransition';

describe('ECO 상태 전이 규칙', () => {
  it('정상 흐름 DRAFT→REVIEW→APPROVED 와 REVIEW→REJECTED, REJECTED→DRAFT 는 통과한다', () => {
    expect(() => assertEcoTransition({ from: 'DRAFT', to: 'REVIEW', actorUid: 'a', createdBy: 'a' })).not.toThrow();
    expect(() => assertEcoTransition({ from: 'REVIEW', to: 'APPROVED', actorUid: 'b', createdBy: 'a' })).not.toThrow();
    expect(() => assertEcoTransition({ from: 'REVIEW', to: 'REJECTED', actorUid: 'a', createdBy: 'a' })).not.toThrow();
    expect(() => assertEcoTransition({ from: 'REJECTED', to: 'DRAFT', actorUid: 'a', createdBy: 'a' })).not.toThrow();
  });

  it('결재를 건너뛰는 DRAFT→APPROVED 는 409 ECO_STATE_INVALID', () => {
    try {
      assertEcoTransition({ from: 'DRAFT', to: 'APPROVED', actorUid: 'b', createdBy: 'a' });
      throw new Error('통과하면 안 된다');
    } catch (e) {
      expect(e).toBeInstanceOf(EcoTransitionError);
      expect((e as EcoTransitionError).code).toBe('ECO_STATE_INVALID');
      expect((e as EcoTransitionError).status).toBe(409);
    }
  });

  it('손으로 EFFECTIVE 로 바꾸거나 APPROVED·EFFECTIVE 에서 되돌리는 것은 모두 409', () => {
    for (const [from, to] of [['APPROVED', 'EFFECTIVE'], ['APPROVED', 'REJECTED'], ['EFFECTIVE', 'DRAFT'], ['DRAFT', 'EFFECTIVE'], ['REVIEW', 'DRAFT']] as const) {
      expect(() => assertEcoTransition({ from, to, actorUid: 'b', createdBy: 'a' })).toThrow(EcoTransitionError);
    }
  });

  it('작성자 본인의 승인은 403 ECO_SELF_APPROVAL', () => {
    try {
      assertEcoTransition({ from: 'REVIEW', to: 'APPROVED', actorUid: 'a', createdBy: 'a' });
      throw new Error('통과하면 안 된다');
    } catch (e) {
      expect(e).toBeInstanceOf(EcoTransitionError);
      expect((e as EcoTransitionError).code).toBe('ECO_SELF_APPROVAL');
      expect((e as EcoTransitionError).status).toBe(403);
    }
  });
});
