import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { User } from '@supabase/supabase-js';
import type { MeProfile } from '@/lib/v2/profile';
import { MODULE_IDS } from '@/lib/billing/seatTypes';
import { fromMeProfile } from '../fromMeProfile';

const mockUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'owner@example.com',
  factors: [],
} as unknown as User;

const baseMe: MeProfile = {
  authUserId: '11111111-1111-4111-8111-111111111111',
  isPlatformOperator: false,
  operatorMfaOk: false,
  aal: 'aal2',
  requiresMfa: false,
  memberships: [],
  companies: [],
  currentCompanyId: '22222222-2222-4222-8222-222222222222',
  profile: {
    company: {
      id: '22222222-2222-4222-8222-222222222222',
      code: 'C001',
      name: '테스트회사',
      status: 'ACTIVE',
    },
    member: {
      id: '33333333-3333-4333-8333-333333333333',
      name: '대표자',
      status: 'ACTIVE',
    },
    grade: { code: 'CEO', name: '대표이사', rank: 100 },
    employee: null,
    companyWide: true,
    seatAssigned: false,
    branches: [],
    permissions: [],
    subscription: null,
    aiTokenBalance: 0,
    settings: {},
  },
};

describe('fromMeProfile', () => {
  const prevPublic = process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE;
  const prevServer = process.env.COBIL_LOCAL_MODE;

  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE;
    delete process.env.COBIL_LOCAL_MODE;
  });

  afterEach(() => {
    if (prevPublic === undefined) delete process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE;
    else process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE = prevPublic;
    if (prevServer === undefined) delete process.env.COBIL_LOCAL_MODE;
    else process.env.COBIL_LOCAL_MODE = prevServer;
  });

  it('로컬 모드에서 subscription이 null이면 8개 모듈을 모두 ACTIVE로 연다', () => {
    process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE = 'true';
    const appUser = fromMeProfile(mockUser, baseMe);
    expect(appUser).not.toBeNull();
    expect(appUser!.subscriptionStatus).toBe('ACTIVE');
    expect(appUser!.moduleAccess).toEqual([...MODULE_IDS]);
    expect(appUser!.activeModules?.core).toEqual({ status: 'ACTIVE', expiresAt: null });
    for (const id of MODULE_IDS) {
      expect(appUser!.activeModules?.[id]?.status).toBe('ACTIVE');
    }
  });

  it('SaaS 모드에서 subscription이 null이면 기존과 동일하게 빈 권한을 반환한다', () => {
    const appUser = fromMeProfile(mockUser, baseMe);
    expect(appUser).not.toBeNull();
    expect(appUser!.subscriptionStatus).toBeNull();
    expect(appUser!.moduleAccess).toEqual([]);
    expect(appUser!.activeModules).toEqual({});
  });
});
