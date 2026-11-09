/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import SidebarMenuHeader from '@/components/sidebar/SidebarMenuHeader';

afterEach(() => {
  cleanup();
});

// Mock next/navigation
const mockParams = vi.fn(() => ({ lang: 'ko' }));
vi.mock('next/navigation', () => ({
  useParams: () => mockParams(),
  usePathname: () => '/ko/dashboard',
}));

// Mock next/image
vi.mock('next/image', () => ({
  default: (props: any) => <img {...props} />,
}));

describe('Sidebar Logo Link Route Language', () => {
  it('로그인 사용자의 로고 링크는 대문자 /KO/dashboard 가 아니라 소문자 세그먼트 /ko/dashboard 여야 한다', () => {
    mockParams.mockReturnValue({ lang: 'ko' });
    const dummyUser = { uid: 'u1', company_code: 'COMP_A' };
    render(<SidebarMenuHeader appUser={dummyUser} onClose={() => {}} />);

    const link = screen.getByRole('link');
    const href = link.getAttribute('href');

    expect(href).not.toContain('/KO');
    expect(href).not.toContain('/EN');
    expect(href).toBe('/ko/dashboard');
  });

  it('비로그인 사용자의 로고 링크는 /KO 가 아니라 소문자 세그먼트 /ko 여야 한다', () => {
    mockParams.mockReturnValue({ lang: 'ko' });
    render(<SidebarMenuHeader appUser={null} onClose={() => {}} />);

    const link = screen.getByRole('link');
    const href = link.getAttribute('href');

    expect(href).not.toBe('/KO');
    expect(href).toBe('/ko');
  });

  it('영문 경로(/en) 접근 시 로고 링크는 /en/dashboard 여야 한다 (404 /en/KO 방지)', () => {
    mockParams.mockReturnValue({ lang: 'en' });
    const dummyUser = { uid: 'u1', company_code: 'COMP_A' };
    render(<SidebarMenuHeader appUser={dummyUser} onClose={() => {}} />);

    const link = screen.getByRole('link');
    const href = link.getAttribute('href');

    expect(href).not.toContain('/KO');
    expect(href).toBe('/en/dashboard');
  });
});
