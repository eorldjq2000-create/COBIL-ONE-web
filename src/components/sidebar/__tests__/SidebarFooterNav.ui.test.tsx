// @vitest-environment jsdom
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { SidebarFooterNav } from '../SidebarFooterNav';
import type { AppUser } from '@/contexts/AuthContext';

let mockAppUser: Partial<AppUser> | null = null;

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: mockAppUser,
    isLoading: false,
  }),
}));

vi.mock('@/hooks/useLocalizedRouter', () => ({
  useLocalizedRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
  }),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

const mockT = (key: string) => {
  const map: Record<string, string> = {
    'nav.boardNotice': '공지사항',
    'nav.systemNotice': '시스템 공지',
    'nav.billing': '구독 및 결제 관리',
    'nav.settings': '시스템설정',
    'nav.logout': '로그아웃',
  };
  return map[key] || key;
};

describe('SidebarFooterNav UI permissions (v2)', () => {
  afterEach(() => {
    cleanup();
    mockAppUser = null;
  });

  it('renders settings menu for company master/admin', () => {
    mockAppUser = {
      uid: 'admin-1',
      role: 'master',
      company_code: 'COMP_01',
      custom_permissions: { canManageSettings: true },
    } as AppUser;

    render(
      <SidebarFooterNav
        pathname="/dashboard"
        onClose={vi.fn()}
        handleLogout={vi.fn()}
        t={mockT}
      />
    );

    const settingsLink = screen.queryByRole('link', { name: '시스템설정' });
    expect(settingsLink).not.toBeNull();
  });

  it('hides settings menu for branch staff without settings permission', () => {
    mockAppUser = {
      uid: 'staff-1',
      role: 'staff',
      company_code: 'COMP_01',
      branch: '지점A',
      custom_permissions: { canManageSettings: false },
    } as AppUser;

    render(
      <SidebarFooterNav
        pathname="/dashboard"
        onClose={vi.fn()}
        handleLogout={vi.fn()}
        t={mockT}
      />
    );

    const settingsLink = screen.queryByRole('link', { name: '시스템설정' });
    expect(settingsLink).toBeNull();
  });

  it('renders settings menu for staff with explicit canManageSettings permission', () => {
    mockAppUser = {
      uid: 'staff-settings-1',
      role: 'staff',
      company_code: 'COMP_01',
      custom_permissions: { canManageSettings: true },
    } as AppUser;

    render(
      <SidebarFooterNav
        pathname="/dashboard"
        onClose={vi.fn()}
        handleLogout={vi.fn()}
        t={mockT}
      />
    );

    const settingsLink = screen.queryByRole('link', { name: '시스템설정' });
    expect(settingsLink).not.toBeNull();
  });
});
