import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import SubscriptionGuard from '../../SubscriptionGuard';

let mockUser: any = {};
let mockFlags: any = {};

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: mockUser, loading: false }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO' }),
}));

vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => mockFlags,
}));

const ALL_W4 = ['C', 'B', 'Z', 'X', 'AD', 'I', 'G', 'D', 'L', 'T', 'N', 'S', 'P', 'U', 'F', 'H', 'A', 'Q'];
function w4(on: string[]) {
  const res: Record<string, boolean> = {};
  for (const id of ALL_W4) {
    res[id] = on.includes(id) || ['C', 'B', 'Z', 'X', 'AD'].includes(id);
  }
  return res;
}

describe('SubscriptionGuard Flags', () => {
  beforeEach(() => {
    mockUser = {};
    mockFlags = {};
  });

  afterEach(() => {
    cleanup();
  });

  it('G1 W4 켜짐 우선', () => {
    mockFlags = { modulesReady: true, modules: w4(['L', 'T']) };
    mockUser = { role: 'master', subscriptionStatus: 'SUSPENDED', activeModules: {} };
    render(
      <SubscriptionGuard moduleId="scm">
        <div data-testid="c" />
      </SubscriptionGuard>,
    );
    expect(screen.getByTestId('c')).toBeDefined();
  });

  it('G2 W4 꺼짐 = W3', () => {
    mockFlags = { modulesReady: true, modules: w4(['L']) };
    mockUser = {
      role: 'master',
      subscriptionStatus: 'ACTIVE',
      activeModules: { scm: { status: 'ACTIVE', expiresAt: '2099-12-31' } },
      moduleAccess: ['scm'],
    };
    render(
      <SubscriptionGuard moduleId="scm">
        <div data-testid="c" />
      </SubscriptionGuard>,
    );
    expect(screen.queryByTestId('c')).toBeNull();
    const locked = screen.getByTestId('module-locked');
    expect(locked).toBeDefined();
    expect(locked.textContent).toContain('이 기능은 스마트 SCM & 물류 모듈에 포함돼요');
    expect(locked.textContent).toContain('B2B 숏츠형 물류 뷰어, 수불 관리, 타임라인');
    const link = screen.getByRole('link', { name: '모듈 보기' });
    expect(link.getAttribute('href')).toBe('/ko/settings/billing');
  });

  it('G3 배정 없음', () => {
    mockFlags = { modulesReady: true, modules: w4(['L', 'T']) };
    mockUser = { role: 'master', subscriptionStatus: 'SUSPENDED', activeModules: {}, moduleAccess: ['sales'] };
    render(
      <SubscriptionGuard moduleId="scm">
        <div data-testid="c" />
      </SubscriptionGuard>,
    );
    expect(screen.queryByTestId('c')).toBeNull();
    expect(screen.getByText('auth.moduleNotAssigned')).toBeDefined();
  });

  it('G4 flags 준비 전 = 옛 판정', () => {
    mockFlags = { modulesReady: false, modules: {} };
    mockUser = {
      subscriptionStatus: 'ACTIVE',
      activeModules: { scm: { status: 'ACTIVE', expiresAt: '2099-12-31' } },
      moduleAccess: ['scm'],
    };
    const { unmount } = render(
      <SubscriptionGuard moduleId="scm">
        <div data-testid="c" />
      </SubscriptionGuard>,
    );
    expect(screen.getByTestId('c')).toBeDefined();
    unmount();

    mockUser = { subscriptionStatus: 'ACTIVE', activeModules: {} };
    render(
      <SubscriptionGuard moduleId="scm">
        <div data-testid="c" />
      </SubscriptionGuard>,
    );
    expect(screen.queryByTestId('c')).toBeNull();
    expect(screen.getByText('auth.subscriptionRequired')).toBeDefined();
    expect(screen.queryByTestId('module-locked')).toBeNull();
  });

  it('G5 feature·차단', () => {
    mockFlags = { modulesReady: true, modules: w4(['S', 'P', 'U']) };
    mockUser = { role: 'master', activeModules: {} };
    const { unmount } = render(
      <SubscriptionGuard feature="purchase">
        <div data-testid="c" />
      </SubscriptionGuard>,
    );
    expect(screen.getByTestId('c')).toBeDefined();
    unmount();

    mockUser = { role: 'master', is_blocked: true, activeModules: {} };
    const { unmount: unmount2 } = render(
      <SubscriptionGuard feature="purchase">
        <div data-testid="c" />
      </SubscriptionGuard>,
    );
    expect(screen.queryByTestId('c')).toBeNull();
    unmount2();

    mockFlags = { modulesReady: true, modules: w4([]) };
    mockUser = {
      subscriptionStatus: 'ACTIVE',
      activeModules: { addon_bank: { status: 'ACTIVE', expiresAt: '2099-12-31' } },
    };
    render(
      <SubscriptionGuard moduleId="addon_bank">
        <div data-testid="c" />
      </SubscriptionGuard>,
    );
    expect(screen.getByTestId('c')).toBeDefined();
  });
});

describe('SubscriptionGuard 로컬 모드', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
  });

  it('G6 로컬 모드 잠금 화면에는 결제 화면 링크가 없다', () => {
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    mockFlags = { modulesReady: true, modules: w4([]) };
    mockUser = { role: 'master', subscriptionStatus: 'ACTIVE', activeModules: {} };
    render(
      <SubscriptionGuard moduleId="scm">
        <div data-testid="c" />
      </SubscriptionGuard>,
    );
    expect(screen.getByTestId('module-locked')).toBeDefined();
    expect(screen.queryByRole('link', { name: '모듈 보기' })).toBeNull();
  });

  it('G7 로컬 모드 구독 안내에는 구독 관리 링크가 없다', () => {
    vi.stubEnv('NEXT_PUBLIC_COBIL_LOCAL_MODE', 'true');
    mockFlags = { modulesReady: false, modules: {} };
    mockUser = { role: 'master', subscriptionStatus: 'SUSPENDED', activeModules: {} };
    render(
      <SubscriptionGuard moduleId="scm">
        <div data-testid="c" />
      </SubscriptionGuard>,
    );
    expect(screen.queryByTestId('c')).toBeNull();
    expect(screen.queryByRole('link', { name: 'auth.manageSubscription' })).toBeNull();
  });
});
