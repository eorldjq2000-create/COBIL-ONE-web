import { describe, expect, it } from 'vitest';
import type { AppUser } from '@/contexts/AuthContext';
import { canReadHrEvaluations, canReadCandidates } from './hrReadGuards';

function makeUser(partial: Partial<AppUser>): AppUser {
  return {
    uid: 'u-1',
    email: 'user@test.com',
    company_code: 'COMP-A',
    company_name: '회사A',
    role: 'staff',
    user_name: '테스트',
    rank: '사원',
    ...partial,
  };
}

describe('hrReadGuards', () => {
  it('null / undefined 사용자는 모두 false', () => {
    expect(canReadHrEvaluations(null)).toBe(false);
    expect(canReadHrEvaluations(undefined)).toBe(false);
    expect(canReadCandidates(null)).toBe(false);
    expect(canReadCandidates(undefined)).toBe(false);
  });

  it('role master 는 evaluations, candidates 모두 true', () => {
    const master = makeUser({ role: 'master', rank: '사원' });
    expect(canReadHrEvaluations(master)).toBe(true);
    expect(canReadCandidates(master)).toBe(true);
  });

  it('role admin (개인 권한 없음) 은 false (DB 규칙 일치)', () => {
    const admin = makeUser({ role: 'admin', rank: '사원' });
    expect(canReadHrEvaluations(admin)).toBe(false);
    expect(canReadCandidates(admin)).toBe(false);
  });

  it('이사 / 대표 직급은 true', () => {
    const exec1 = makeUser({ rank: '이사' });
    const exec2 = makeUser({ rank: '대표' });
    expect(canReadHrEvaluations(exec1)).toBe(true);
    expect(canReadCandidates(exec1)).toBe(true);
    expect(canReadHrEvaluations(exec2)).toBe(true);
    expect(canReadCandidates(exec2)).toBe(true);
  });

  it('사원 + canViewEvaluations 개인 권한 true 는 true', () => {
    const user = makeUser({
      rank: '사원',
      custom_permissions: { canViewEvaluations: true },
    });
    expect(canReadHrEvaluations(user)).toBe(true);
    expect(canReadCandidates(user)).toBe(true);
  });

  it('사원 + 권한표만 true (개인 custom_permissions 없음) 는 false', () => {
    const user = makeUser({ rank: '사원', custom_permissions: {} });
    expect(canReadHrEvaluations(user)).toBe(false);
    expect(canReadCandidates(user)).toBe(false);
  });

  it('지원자: 사원 + canViewHR true 는 candidates true, evaluations false', () => {
    const user = makeUser({
      rank: '사원',
      custom_permissions: { canViewHR: true },
    });
    expect(canReadHrEvaluations(user)).toBe(false);
    expect(canReadCandidates(user)).toBe(true);
  });

  it('canViewAllPayroll 만 가진 사용자는 둘 다 false', () => {
    const user = makeUser({
      rank: '사원',
      custom_permissions: { canViewAllPayroll: true },
    });
    expect(canReadHrEvaluations(user)).toBe(false);
    expect(canReadCandidates(user)).toBe(false);
  });
});
