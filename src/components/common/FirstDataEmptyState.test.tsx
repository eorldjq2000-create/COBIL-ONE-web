import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import FirstDataEmptyState from './FirstDataEmptyState';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key: string) => key,
  }),
}));

describe('FirstDataEmptyState', () => {
  it('renders nothing when isEmpty is false', () => {
    const html = renderToStaticMarkup(
      React.createElement(FirstDataEmptyState, {
        isEmpty: false,
        message: '테스트 메시지',
        actionLabel: '등록하기',
        href: '/test',
        canCreate: true,
      })
    );
    expect(html).toBe('');
  });

  it('renders action link matching href when isEmpty and canCreate are true', () => {
    const html = renderToStaticMarkup(
      React.createElement(FirstDataEmptyState, {
        isEmpty: true,
        message: '아직 등록된 창고가 없습니다',
        actionLabel: '첫 창고 만들기',
        href: '/ko/warehouse',
        canCreate: true,
      })
    );
    expect(html).toContain('href="/ko/warehouse"');
    expect(html).toContain('첫 창고 만들기');
    expect(html).toContain('아직 등록된 창고가 없습니다');
  });

  it('renders permission notice and no link when canCreate is false', () => {
    const html = renderToStaticMarkup(
      React.createElement(FirstDataEmptyState, {
        isEmpty: true,
        message: '아직 등록된 창고가 없습니다',
        actionLabel: '첫 창고 만들기',
        href: '/ko/warehouse',
        canCreate: false,
      })
    );
    expect(html).not.toContain('href=');
    expect(html).not.toContain('첫 창고 만들기');
    expect(html).toContain('권한이 없어 등록할 수 없습니다. 관리자에게 권한을 요청하세요.');
  });
});
