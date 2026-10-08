import { describe, expect, it } from 'vitest';
import type { User } from 'firebase/auth';
import { buildAdminAppUser, buildAppUserFromData } from './buildAppUser';

describe('buildAppUser - 지점 필드 및 branch_isolation 매핑 검증', () => {
  const mockUser = {
    uid: 'test-branch-user',
    email: 'branch@example.com',
  } as unknown as User;

  it('allowed_branch_uids 에서 비문자열(null, 3)을 제거하고 문자열만 유지한다', () => {
    const baseUserData = {
      email: 'branch@example.com',
      branch_uid: 'B2',
      allowed_branch_uids: [null, 3, 'B2'],
    };
    const companyDataCache = {
      branch_isolation: true,
    };

    const appUser = buildAppUserFromData(
      mockUser,
      baseUserData,
      companyDataCache,
      false,
      false
    );

    expect(appUser).not.toBeNull();
    expect(appUser?.allowed_branch_uids).toEqual(['B2']);
    expect(appUser?.branch_uid).toBe('B2');
    expect(appUser?.branch_isolation).toBe(true);
    expect(appUser?.branch).toBeUndefined();
  });

  it('회사 문서의 branch_isolation 이 문자열 "true" 일 때는 false 로 엄격 검증한다', () => {
    const baseUserData = {
      email: 'branch@example.com',
      branch_uid: 'B1',
      allowed_branch_uids: ['B1'],
    };
    const companyDataCache = {
      branch_isolation: 'true', // 문자열 true -> false 여야 함
    };

    const appUser = buildAppUserFromData(
      mockUser,
      baseUserData,
      companyDataCache,
      false,
      false
    );

    expect(appUser).not.toBeNull();
    expect(appUser?.branch_isolation).toBe(false);
    expect(appUser?.branch).toBeUndefined();
  });

  it('회사 문서의 branch_isolation 이 불리언 true 일 때만 true 반환', () => {
    const baseUserData = {
      email: 'branch@example.com',
    };
    const companyDataCache = {
      branch_isolation: true,
    };

    const appUser = buildAppUserFromData(
      mockUser,
      baseUserData,
      companyDataCache,
      false,
      false
    );

    expect(appUser?.branch_isolation).toBe(true);
    expect(appUser?.branch_uid).toBeNull();
    expect(appUser?.allowed_branch_uids).toEqual([]);
    expect(appUser?.branch).toBeUndefined();
  });

  it('buildAdminAppUser 는 branch_uid: null, allowed_branch_uids: [], branch_isolation: false', () => {
    const adminUser = buildAdminAppUser(mockUser);
    expect(adminUser.branch_uid).toBeNull();
    expect(adminUser.allowed_branch_uids).toEqual([]);
    expect(adminUser.branch_isolation).toBe(false);
    expect(adminUser.branch).toBeUndefined();
  });
});
