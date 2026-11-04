import { describe, it, expect } from 'vitest';
import {
  ALLOWED_PROJECT_TRANSITIONS,
  canTransitionProjectStatus,
  validateProjectTransition,
} from './projectStatus';
import type { ProjectStatus } from './projectTypes';

describe('projectStatus 전이 규칙 순수 함수', () => {
  it('기본 상태 전이 테이블이 정의되어 있다', () => {
    expect(ALLOWED_PROJECT_TRANSITIONS.PLANNING).toEqual(['IN_PROGRESS', 'CANCELLED']);
    expect(ALLOWED_PROJECT_TRANSITIONS.IN_PROGRESS).toEqual(['ON_HOLD', 'COMPLETED', 'CANCELLED']);
    expect(ALLOWED_PROJECT_TRANSITIONS.ON_HOLD).toEqual(['IN_PROGRESS', 'CANCELLED']);
    expect(ALLOWED_PROJECT_TRANSITIONS.COMPLETED).toEqual([]);
    expect(ALLOWED_PROJECT_TRANSITIONS.CANCELLED).toEqual([]);
  });

  it('동일한 상태로의 전이는 불가하다', () => {
    const statuses: ProjectStatus[] = ['PLANNING', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED'];
    for (const s of statuses) {
      expect(canTransitionProjectStatus(s, s)).toBe(false);
      const res = validateProjectTransition(s, s);
      expect(res.ok).toBe(false);
      expect(res.reason).toContain('동일한 상태');
    }
  });

  it('PLANNING -> IN_PROGRESS 정상 전이', () => {
    expect(canTransitionProjectStatus('PLANNING', 'IN_PROGRESS')).toBe(true);
    expect(validateProjectTransition('PLANNING', 'IN_PROGRESS').ok).toBe(true);
  });

  it('PLANNING -> CANCELLED 정상 전이', () => {
    expect(canTransitionProjectStatus('PLANNING', 'CANCELLED')).toBe(true);
    expect(validateProjectTransition('PLANNING', 'CANCELLED').ok).toBe(true);
  });

  it('PLANNING -> COMPLETED 직접 전이는 불가', () => {
    expect(canTransitionProjectStatus('PLANNING', 'COMPLETED')).toBe(false);
    const res = validateProjectTransition('PLANNING', 'COMPLETED');
    expect(res.ok).toBe(false);
    expect(res.reason).toContain('전이할 수 없습니다');
  });

  it('IN_PROGRESS -> COMPLETED 정상 전이', () => {
    expect(canTransitionProjectStatus('IN_PROGRESS', 'COMPLETED')).toBe(true);
    expect(validateProjectTransition('IN_PROGRESS', 'COMPLETED').ok).toBe(true);
  });

  it('COMPLETED 완료 상태는 terminal이므로 다른 상태로 전이 불가', () => {
    expect(canTransitionProjectStatus('COMPLETED', 'IN_PROGRESS')).toBe(false);
    expect(canTransitionProjectStatus('COMPLETED', 'CANCELLED')).toBe(false);
    expect(validateProjectTransition('COMPLETED', 'IN_PROGRESS').ok).toBe(false);
  });

  it('CANCELLED 취소 상태는 terminal이므로 다른 상태로 전이 불가', () => {
    expect(canTransitionProjectStatus('CANCELLED', 'PLANNING')).toBe(false);
    expect(validateProjectTransition('CANCELLED', 'PLANNING').ok).toBe(false);
  });
});
