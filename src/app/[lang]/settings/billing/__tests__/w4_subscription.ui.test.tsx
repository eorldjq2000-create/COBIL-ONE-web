import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { BillingOverview } from '../components/BillingOverview';
import { setAuthProviderForTest } from '@/lib/v2/auth';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (str: string) => str,
    formatCurrency: (val: number) => `${val.toLocaleString()} 원`,
  }),
}));

describe('W4 Subscription Rights & Overview UI Tests', () => {
  let restoreAuth: (() => void) | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    restoreAuth = setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'mock-valid-token' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
    if (restoreAuth) restoreAuth();
  });

  it('1. 서버 확정 전 권리/토큰 증가 0 및 조회 실패 시 무제한 폴백이 발생하지 않는다', async () => {
    // 권리 조회 실패 혹은 초기 상태
    const emptyAppUser = {
      uid: 'user-002',
      role: 'staff',
      company_code: 'COMP_TEST',
      serviceCredits: 0,
      activeModules: {},
    };

    render(
      <BillingOverview
        appUser={emptyAppUser}
        formatCurrency={(val) => `${val.toLocaleString()} 원`}
        t={(str) => str}
        selectedModuleCount={0}
        serviceCredits={0}
        trialDaysLeft={0}
      />
    );

    // 무제한 또는 임의 부여된 권리가 없어야 함
    expect(screen.queryByText(/무제한 이용/)).toBeNull();
    expect(screen.getByText('0 원')).toBeDefined();
  });

  it('2. 서버 원장에서 확정된 크레딧 및 구독 잔여 일수가 정확히 반영된다', async () => {
    const activeAppUser = {
      uid: 'user-master-001',
      role: 'master',
      company_code: 'COMP_TEST',
      serviceCredits: 50000,
      subscription_end_date: '2026-11-20T00:00:00.000Z',
    };

    render(
      <BillingOverview
        appUser={activeAppUser}
        formatCurrency={(val) => `${val.toLocaleString()} 원`}
        t={(str) => str}
        selectedModuleCount={3}
        serviceCredits={50000}
        trialDaysLeft={11}
      />
    );

    expect(screen.getByText('50,000 원')).toBeDefined();
    expect(screen.getByText('총 20명')).toBeDefined();
    expect(screen.getByText(/11일 남음/)).toBeDefined();
  });
});
