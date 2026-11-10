// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import SidebarMenuList from '../SidebarMenuList';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ lang: 'ko' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/dashboard',
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

vi.mock('../SidebarFooterNav', () => ({
  SidebarFooterNav: () => <div data-testid="footer-nav">Footer</div>,
}));

vi.mock('@/contexts/FeatureFlagContext', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    useFeatureFlags: vi.fn(),
  };
});

describe('SidebarMenuList - W4 모듈 온오프에 따른 메뉴 숨김 검증', () => {
  const defaultProps = {
    appUser: { is_approved: true, role: 'admin' },
    pathname: '/dashboard',
    onClose: vi.fn(),
    lists: [],
    hasListPermission: true,
    isListsExpanded: false,
    setIsListsExpanded: vi.fn(),
    editingListId: null,
    setEditingListId: vi.fn(),
    editingListName: '',
    setEditingListName: vi.fn(),
    handleSaveListName: vi.fn(),
    setEditingList: vi.fn(),
    setEditingListForm: vi.fn(),
    handleDeleteList: vi.fn(),
    setIsCreateModalOpen: vi.fn(),
    hasModule: () => true,
    expandedErpModule: null,
    toggleErpModule: vi.fn(),
    globalMenus: {},
    setUpgradeFeature: vi.fn(),
    handleLogout: vi.fn(),
  };

  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('모든 모듈이 활성화되었을 때: 전체 메뉴 및 카테고리가 모두 노출된다', () => {
    vi.mocked(useFeatureFlags).mockReturnValue({
      isAutoScrapingReady: true,
      isDemoMode: false,
      isAutoPayReady: true,
      modules: {},
      isModuleEnabled: () => true,
    });

    render(<SidebarMenuList {...defaultProps} />);

    // NavItem
    expect(screen.getByText('nav.dashboard')).toBeDefined();
    expect(screen.getByText('nav.analytics')).toBeDefined();

    // 주요 카테고리
    expect(screen.getByText('cat.finance')).toBeDefined();
    expect(screen.getByText('cat.hr')).toBeDefined();
    expect(screen.getByText('mod.approval')).toBeDefined();
    expect(screen.getByText('cat.management')).toBeDefined();
  });

  it('F(회계) 모듈이 꺼져 있을 때: 회계 카테고리(cat.finance)가 사이드바에서 숨겨진다', () => {
    vi.mocked(useFeatureFlags).mockReturnValue({
      isAutoScrapingReady: true,
      isDemoMode: false,
      isAutoPayReady: true,
      modules: { F: false },
      isModuleEnabled: (id: string) => id.toUpperCase() !== 'F',
    });

    render(<SidebarMenuList {...defaultProps} />);

    // 회계는 숨겨져야 함
    expect(screen.queryByText('cat.finance')).toBeNull();

    // 다른 카테고리는 유지되어야 함
    expect(screen.getByText('cat.hr')).toBeDefined();
    expect(screen.getByText('mod.approval')).toBeDefined();
  });

  it('D(대시보드·경영) 모듈이 꺼져 있을 때: nav.analytics 및 경영 카테고리가 숨겨진다', () => {
    vi.mocked(useFeatureFlags).mockReturnValue({
      isAutoScrapingReady: true,
      isDemoMode: false,
      isAutoPayReady: true,
      modules: { D: false },
      isModuleEnabled: (id: string) => id.toUpperCase() !== 'D',
    });

    render(<SidebarMenuList {...defaultProps} />);

    // analytics 메뉴와 경영 카테고리가 숨겨져야 함
    expect(screen.queryByText('nav.analytics')).toBeNull();
    expect(screen.queryByText('cat.management')).toBeNull();

    // 홈 대시보드는 유지
    expect(screen.getByText('nav.dashboard')).toBeDefined();
  });

  it('A(결재) 모듈이 꺼져 있을 때: 전자결재(mod.approval) 카테고리가 숨겨진다', () => {
    vi.mocked(useFeatureFlags).mockReturnValue({
      isAutoScrapingReady: true,
      isDemoMode: false,
      isAutoPayReady: true,
      modules: { A: false },
      isModuleEnabled: (id: string) => id.toUpperCase() !== 'A',
    });

    render(<SidebarMenuList {...defaultProps} />);

    expect(screen.queryByText('mod.approval')).toBeNull();
    expect(screen.getByText('cat.finance')).toBeDefined();
  });
});
