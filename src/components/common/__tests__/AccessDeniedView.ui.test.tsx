// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (key: string) => key }),
}));

import AccessDeniedView from '@/components/common/AccessDeniedView';

describe('AccessDeniedView', () => {
  afterEach(() => {
    cleanup();
  });

  it.each([
    ['403', '접근 권한이 없습니다'],
    ['401', '인증이 필요합니다'],
  ] as const)('variant=%s 는 상태 배지와 대시보드·로그인 링크를 렌더링한다', (variant, title) => {
    render(<AccessDeniedView variant={variant} />);

    expect(screen.getByText(variant)).toBeTruthy();
    expect(screen.getByRole('heading', { name: title })).toBeTruthy();

    const dashboardLink = screen.getByRole('link', { name: '대시보드로 이동' });
    expect(dashboardLink.getAttribute('href')).toBe('/ko/dashboard');

    const loginLink = screen.getByRole('link', { name: '로그인 화면으로 돌아가기' });
    expect(loginLink.getAttribute('href')).toBe('/ko/login');
  });
});
