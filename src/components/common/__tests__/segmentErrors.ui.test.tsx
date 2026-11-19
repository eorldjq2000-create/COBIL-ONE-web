// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

import { SegmentErrorFallback } from '@/components/common/SegmentErrorFallback';
import EhsError from '@/app/[lang]/ehs/error';
import ServiceError from '@/app/[lang]/service/error';
import PortalError from '@/app/[lang]/portal/error';
import SystemNoticesError from '@/app/[lang]/system-notices/error';
import DashboardGroupError from '@/app/[lang]/(dashboard)/error';

function boom(): Error {
  const e = new Error('화면 오류');
  e.stack = 'Error: 화면 오류\n    at secret (C:/internal/path.ts:1:1)';
  return e;
}

describe('기능별 오류 화면과 오류 상세 노출 (PGR115)', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it.each([
    ['ehs', EhsError, '환경·안전 페이지 오류 발생'],
    ['service', ServiceError, 'AS·서비스 페이지 오류 발생'],
    ['portal', PortalError, '거래처 포털 페이지 오류 발생'],
    ['system-notices', SystemNoticesError, '시스템 공지 페이지 오류 발생'],
    ['(dashboard)', DashboardGroupError, '분석·매뉴얼 페이지 오류 발생'],
  ])('%s 오류 화면은 기능 이름 제목과 다시 시도 버튼을 보여준다', (_name, Comp, title) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reset = vi.fn();
    render(<Comp error={boom()} reset={reset} />);
    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    screen.getByRole('button', { name: '다시 시도' }).click();
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it('운영(production)에서는 오류 상세(스택)를 그리지 않는다', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('NODE_ENV', 'production');
    const { container } = render(<SegmentErrorFallback error={boom()} reset={() => {}} />);
    expect(screen.queryByText('오류 상세 보기')).toBeNull();
    expect(container.textContent ?? '').not.toContain('C:/internal/path.ts');
  });

  it('개발 환경에서는 오류 상세(스택)를 그대로 보여준다', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('NODE_ENV', 'development');
    const { container } = render(<SegmentErrorFallback error={boom()} reset={() => {}} />);
    expect(screen.getByText('오류 상세 보기')).toBeTruthy();
    expect(container.textContent ?? '').toContain('C:/internal/path.ts');
  });
});
