import { describe, expect, it } from 'vitest';
import type { User } from 'firebase/auth';
import { buildAppUserFromData } from './buildAppUser';

describe('buildAppUserFromData - 크레딧 출처 회사 문서 우선순위 검증', () => {
  const mockUser = {
    uid: 'test-uid-123',
    email: 'test@example.com',
  } as unknown as User;

  it('(a) 회사 serviceCredits: 5000, 사용자 serviceCredits: 100 -> 회사 우선 5000', () => {
    const baseUserData = {
      email: 'test@example.com',
      serviceCredits: 100,
    };
    const companyDataCache = {
      company_name: '테스트회사',
      serviceCredits: 5000,
    };

    const appUser = buildAppUserFromData(
      mockUser,
      baseUserData,
      companyDataCache,
      false,
      false
    );

    expect(appUser).not.toBeNull();
    expect(appUser?.serviceCredits).toBe(5000);
  });

  it('(b) 회사 문서에 serviceCredits 없음(undefined), 사용자 100 -> 사용자 크레딧 100 유지', () => {
    const baseUserData = {
      email: 'test@example.com',
      serviceCredits: 100,
    };
    const companyDataCache = {
      company_name: '테스트회사',
    };

    const appUser = buildAppUserFromData(
      mockUser,
      baseUserData,
      companyDataCache,
      false,
      false
    );

    expect(appUser).not.toBeNull();
    expect(appUser?.serviceCredits).toBe(100);
  });

  it('(c) 회사 serviceCredits: 0 (0은 유효한 잔액), 사용자 100 -> 0 유지 (nullish coalescing)', () => {
    const baseUserData = {
      email: 'test@example.com',
      serviceCredits: 100,
    };
    const companyDataCache = {
      company_name: '테스트회사',
      serviceCredits: 0,
    };

    const appUser = buildAppUserFromData(
      mockUser,
      baseUserData,
      companyDataCache,
      false,
      false
    );

    expect(appUser).not.toBeNull();
    expect(appUser?.serviceCredits).toBe(0);
  });
});
