import { describe, it, expect } from 'vitest';
import {
  normalizeBranchValue,
  isCompanyWide,
  allowedBranchUids,
  canSeeDoc,
  branchScope,
  type BranchUser,
} from './branchScope';

describe('normalizeBranchValue', () => {
  const cases: [unknown, string | null, string][] = [
    [' common ', '공통', "' common ' -> '공통'"],
    ['공용', '공통', "'공용' -> '공통'"],
    ['공통', '공통', "'공통' -> '공통'"],
    ['', null, "빈 문자열 -> null"],
    ['   ', null, "공백 문자열 -> null"],
    [3, null, "숫자 -> null"],
    [null, null, "null -> null"],
    [undefined, null, "undefined -> null"],
    [' B1 ', 'B1', "' B1 ' -> 'B1' trim"],
  ];

  it.each(cases)('정규화 판정: %s -> %s (%s)', (input, expected) => {
    expect(normalizeBranchValue(input)).toBe(expected);
  });
});

describe('isCompanyWide', () => {
  const cases: [BranchUser, boolean, string][] = [
    [{ role: 'master', branch_uid: 'B1' }, true, 'role master -> true'],
    [{ role: 'admin', branch_uid: 'B1' }, true, 'role admin -> true'],
    [{ rank: '대표', branch_uid: 'B1' }, true, 'rank 대표 -> true'],
    [{ rank: '이사', branch_uid: 'B1' }, true, 'rank 이사 -> true'],
    [{ rank: '지점장', branch_uid: 'B1' }, false, '지점장 + B1 -> false'],
    [{ rank: '부장', branch_uid: 'B1' }, false, '부장 + B1 -> false'],
    [{ rank: '사원', branch_uid: undefined }, true, 'branch_uid 없음 -> true (HQ)'],
    [{ rank: '사원', branch_uid: null }, true, 'branch_uid null -> true (HQ)'],
    [{ rank: '사원', branch_uid: '' }, true, "branch_uid 빈문자열 -> true (HQ)"],
    [{ rank: '사원', branch_uid: '   ' }, true, "branch_uid 공백 -> true (HQ)"],
    [{ rank: '사원', branch_uid: 'HQ' }, true, "branch_uid 'HQ' -> true"],
    [{ rank: '사원', branch_uid: 'B1', custom_permissions: { canViewAllBranches: true } }, true, 'canViewAllBranches true -> true'],
    [{ rank: '사원', branch_uid: 'B1', custom_permissions: { canViewAllBranches: 'true' } }, false, 'canViewAllBranches 문자열 "true" -> false'],
    [{ rank: '사원', branch_uid: 'B1', custom_permissions: { canViewAllBranches: false } }, false, 'canViewAllBranches false -> false'],
    [{ rank: 'CEO', branch_uid: 'B1' }, false, "rank 이상값 'CEO' -> false"],
    [{ rank: 99, branch_uid: 'B1' }, false, 'rank 이상값 99 -> false'],
  ];

  it.each(cases)('전사 조회 판정: %s (%s)', (user, expected, desc) => {
    expect(isCompanyWide(user)).toBe(expected);
  });
});

describe('allowedBranchUids', () => {
  it('기본 지점과 공통을 포함한다', () => {
    expect(allowedBranchUids({ branch_uid: 'B1' })).toEqual(['B1', '공통']);
  });

  it('allowed_branch_uids의 유효 문자열을 병합하고 null, 숫자, 빈값, 중복을 제거한다', () => {
    const user: BranchUser = {
      branch_uid: 'B1',
      allowed_branch_uids: ['B2', null, 99, 'B1', '  ', 'B3'],
    };
    expect(allowedBranchUids(user)).toEqual(['B1', 'B2', 'B3', '공통']);
  });
});

describe('canSeeDoc', () => {
  const staffB1: BranchUser = { rank: '사원', branch_uid: 'B1' };
  const hqUser: BranchUser = { rank: '사원', branch_uid: 'HQ' };

  const switchOnCases: [BranchUser, boolean, { branch_uid?: unknown; participant_uids?: unknown }, string, boolean, string][] = [
    [staffB1, true, { branch_uid: 'B1' }, 'user1', true, '문서 B1 -> true'],
    [staffB1, true, { branch_uid: 'B2' }, 'user1', false, '문서 B2 -> false'],
    [staffB1, true, { branch_uid: '공통' }, 'user1', true, "문서 '공통' -> true"],
    [staffB1, true, { branch_uid: 'common' }, 'user1', true, "문서 'common' 정규화 -> true"],
    [staffB1, true, {}, 'user1', false, 'branch_uid 없음 -> false (fail-closed)'],
    [staffB1, true, { branch_uid: null }, 'user1', false, 'branch_uid null -> false'],
    [{ ...staffB1, allowed_branch_uids: ['B2'] }, true, { branch_uid: 'B2' }, 'user1', true, 'allowed B2 포함 시 B2 -> true'],
    [{ ...staffB1, allowed_branch_uids: [null, 99, 'B2'] }, true, { branch_uid: 'B2' }, 'user1', true, 'allowed 이상값 무시 후 B2 -> true'],
    [staffB1, true, { branch_uid: 'B2', participant_uids: ['user1', 'other'] }, 'user1', true, 'participant_uids 에 본인 -> B2 여도 true'],
    [staffB1, true, { branch_uid: 'B2', participant_uids: 'user1' }, 'user1', false, 'participant_uids 가 문자열(비배열) -> 무시 -> false'],
    [staffB1, true, { branch_uid: 'B2', participant_uids: ['other'] }, 'user1', false, 'participant_uids 에 타인만 -> false'],
    [staffB1, false, { branch_uid: 'B2' }, 'user1', true, 'switch off -> 어떤 문서든 true'],
    [staffB1, false, {}, 'user1', true, 'switch off + branch_uid 없음 -> true'],
    [hqUser, true, { branch_uid: 'B2' }, 'user1', true, '전사 사용자(HQ) -> switch on 이어도 true'],
    [hqUser, true, {}, 'user1', true, '전사 사용자 -> branch_uid 없어도 true'],
  ];

  it.each(switchOnCases)('열람 판정: %s (%s)', (user, sw, doc, uid, expected, desc) => {
    expect(canSeeDoc(user, sw, doc, uid)).toBe(expected);
  });
});

describe('branchScope', () => {
  const staffB1: BranchUser = { rank: '사원', branch_uid: 'B1' };
  const hqUser: BranchUser = { rank: '사원', branch_uid: 'HQ' };
  const executive: BranchUser = { rank: '이사', branch_uid: 'B1' };

  it('전사 사용자(HQ, 이사)는 switch 여부 무관 ALL을 반환한다', () => {
    expect(branchScope(hqUser, true)).toBe('ALL');
    expect(branchScope(hqUser, false)).toBe('ALL');
    expect(branchScope(executive, true)).toBe('ALL');
  });

  it('스위치가 꺼져 있으면 지점 직원도 ALL을 반환한다', () => {
    expect(branchScope(staffB1, false)).toBe('ALL');
  });

  it('스위치가 켜져 있으면 지점 직원은 allowedBranchUids 목록을 반환한다', () => {
    expect(branchScope(staffB1, true)).toEqual(['B1', '공통']);

    const userWithAllowed: BranchUser = {
      rank: '대리',
      branch_uid: 'B1',
      allowed_branch_uids: ['B2', 'B1', null],
    };
    expect(branchScope(userWithAllowed, true)).toEqual(['B1', 'B2', '공통']);
  });
});
