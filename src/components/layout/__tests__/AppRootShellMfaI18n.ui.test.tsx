import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

// Mock localStorage for jsdom
const storage: Record<string, string> = {};
const localStorageMock = {
  getItem: vi.fn((key: string) => storage[key] ?? null),
  setItem: vi.fn((key: string, val: string) => { storage[key] = val; }),
  removeItem: vi.fn((key: string) => { delete storage[key]; }),
  clear: vi.fn(() => { for (const k in storage) delete storage[k]; }),
  length: 0,
  key: vi.fn(() => null),
};
Object.defineProperty(window, 'localStorage', { value: localStorageMock, configurable: true });

// Mock next/navigation
vi.mock('next/navigation', () => ({
  usePathname: () => '/ko/login',
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

// Mock useAuthState to trigger MFA stage in AuthProvider
vi.mock('@/contexts/auth/useAuthState', () => ({
  useAuthState: () => ({
    session: {
      access_token: 'fake-jwt-token',
      user: { id: '00000000-0000-4000-a000-000000000001', email: 'admin@cobil.test' },
    },
    currentUser: {
      id: '00000000-0000-4000-a000-000000000001',
      email: 'admin@cobil.test',
    },
    appUser: {
      uid: '00000000-0000-4000-a000-000000000001',
      role: 'admin',
      mfa_enabled: true,
      allowed_branch_uids: [],
    },
    me: {
      authUserId: '00000000-0000-4000-a000-000000000001',
      aal: 'aal1',
      requiresMfa: true,
      currentCompanyId: 'c0000000-0000-4000-a000-000000000001',
    },
    loading: false,
    error: null,
    reloadProfile: vi.fn(),
    selectCompany: vi.fn(),
  }),
}));

// Mock Supabase client for MfaVerification
vi.mock('@/lib/v2/supabase', () => ({
  getSupabaseClient: () => ({
    auth: {
      mfa: {
        listFactors: vi.fn(async () => ({ data: { totp: [] }, error: null })),
      },
    },
  }),
}));

// Mock heavy layout/auxiliary components
vi.mock('@/components/ThemeProvider', () => ({
  ThemeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/system/ErrorLoggingProvider', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/lib/providers/QueryProvider', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/SecurityWrapper', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/PrototypeFreeze', () => ({
  default: () => null,
}));
vi.mock('@/components/common/DemoBadge', () => ({
  default: () => null,
}));
vi.mock('@/components/MainLayout', () => ({
  default: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock('sonner', () => ({
  Toaster: () => null,
}));
vi.mock('@next/third-parties/google', () => ({
  GoogleAnalytics: () => null,
}));

import AppRootShell from '../AppRootShell';

describe('AppRootShell MFA i18n Verification', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('AuthContext 가 MFA 창을 띄울 때 제목이 "추가 인증"(한국어)이고 "auth.mfa" 같은 키 원문이 화면에 없음', async () => {
    render(
      <AppRootShell>
        <div>Content</div>
      </AppRootShell>
    );

    // MFA 창이 로드되면 한글 제목 '추가 인증'이 표시되어야 함
    const heading = await screen.findByRole('heading', { name: '추가 인증' });
    expect(heading).toBeDefined();
    expect(heading.textContent).toBe('추가 인증');

    // 번역되지 않은 키 원문('auth.mfa.')이 화면에 없어야 함
    expect(screen.queryByText(/auth\.mfa/)).toBeNull();
  });
});
