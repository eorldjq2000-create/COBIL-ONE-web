// @vitest-environment jsdom
import React from 'react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { ScmDashboardContent } from '../components/ScmDashboardContent';

vi.mock('@/contexts/LanguageContext', () => {
  const t = (key: string) => key;
  return { useLanguage: () => ({ t, lang: 'ko' }) };
});
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_A' } }),
}));
vi.mock('@/contexts/FeatureFlagContext', () => ({ useFeatureFlags: () => ({ isDemoMode: false }) }));
vi.mock('@/hooks/v2/useV2Realtime', () => ({ useV2Realtime: () => null }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

describe('SCM 입고대기 페이지 집계', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => { cleanup(); restoreAuth(); vi.unstubAllGlobals(); });

  it.each([101, 201])('%i건의 입고대기를 끝 페이지까지 읽고 미발행 발주는 제외한다', async count => {
    const rows = Array.from({ length: count + 1 }, (_, index) => ({
      id: `11111111-1111-4111-8111-${String(index + 1).padStart(12, '0')}`,
      status: index === count ? 'DRAFT' : index % 2 ? 'ISSUED' : 'PARTIALLY_RECEIVED',
    }));
    const offsets: number[] = [];
    fetchMock.mockImplementation(async (input, init) => {
      const url = new URL(String(input), 'https://example.test');
      if (url.pathname === '/api/v2/r/purchase-orders') {
        expect(new Headers(init?.headers).get('x-company-id')).toBe('COMP_A');
        const offset = Number(url.searchParams.get('offset'));
        const limit = Number(url.searchParams.get('limit'));
        offsets.push(offset);
        return jsonResponse({ rows: rows.slice(offset, offset + limit), limit, offset });
      }
      return jsonResponse({ rows: [], limit: 50, offset: 0 });
    });
    render(<ScmDashboardContent />);
    await waitFor(() => expect(screen.getByText(`${count}건`)).toBeDefined());
    expect(offsets).toEqual(count === 101 ? [0, 100] : [0, 100, 200]);
  });

  it.each(['failed-page', 'invalid-page'])('%s이면 부분 집계를 노출하지 않고 준비 중으로 표시한다', async failure => {
    fetchMock.mockImplementation(async input => {
      const url = new URL(String(input), 'https://example.test');
      if (url.pathname !== '/api/v2/r/purchase-orders') return jsonResponse({ rows: [] });
      const offset = Number(url.searchParams.get('offset'));
      if (offset > 0) return failure === 'failed-page'
        ? jsonResponse({ code: 'FORBIDDEN' }, 403)
        : jsonResponse({ rows: [], limit: 100, offset: 0 });
      return jsonResponse({
        rows: Array.from({ length: 100 }, (_, index) => ({
          id: `11111111-1111-4111-8111-${String(index + 1).padStart(12, '0')}`, status: 'ISSUED',
        })), limit: 100, offset: 0,
      });
    });
    render(<ScmDashboardContent />);
    const card = screen.getByText('입고 검수 대기').closest('div')!.parentElement!;
    await waitFor(() => expect(within(card).getByText('준비 중')).toBeDefined());
    expect(within(card).queryByText('100건')).toBeNull();
  });
});
