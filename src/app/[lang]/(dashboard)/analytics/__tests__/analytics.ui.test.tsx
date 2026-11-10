// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import AnalyticsContent from '../components/AnalyticsContent';
import { setAuthProviderForTest } from '@/lib/v2/auth';

const TEST_COMPANY_CODE = 'COMP_ANALYTICS_TEST';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: {
      uid: 'u-analytics-test',
      role: 'admin',
      company_code: TEST_COMPANY_CODE,
      rank: '대표이사',
    },
    isLoading: false,
    currentViewBranchId: null,
  }),
}));

vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => ({ isDemoMode: false }),
}));

vi.mock('../AnalyticsAreaChart', () => ({
  default: () => <div data-testid="analytics-area-chart" />,
}));

describe('D-U1: Analytics Dashboard UI (v2)', () => {
  const mockFetch = vi.fn<typeof fetch>();
  let restoreAuth: (() => void) | null = null;

  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
    restoreAuth = setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'mock-token' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    if (restoreAuth) restoreAuth();
  });

  it('should fetch analytics overview from /api/v2/analytics/overview and render BEP cards', async () => {
    mockFetch.mockImplementation(async (input, init) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');
      const method = (init?.method || 'GET').toUpperCase();

      // 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다
      if (
        url.includes('/api/v2/analytics/overview') &&
        method === 'GET' &&
        companyId === TEST_COMPANY_CODE
      ) {
        return new Response(
          JSON.stringify({
            month: '2026-11',
            sales: { total: '15000000', count: 5 },
            expenses: { total: '5000000', count: 3 },
            daily: [
              { date: '2026-11-01', sales: '5000000', expenses: '2000000' },
              { date: '2026-11-02', sales: '10000000', expenses: '3000000' },
            ],
            days_in_month: 30,
            current_day: 15,
            expenses_hidden: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({ error: 'INVALID_REQUEST' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(<AnalyticsContent />);

    // 헤더 타이틀이 먼저 렌더링되어야 함
    expect(screen.getByText('AI 경영 예측 & 원가 분석 대시보드')).toBeDefined();

    // v2 API 호출 대기 및 단언
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v2/analytics/overview'),
        expect.anything()
      );
    });

    // BEP 데이터 카드 렌더링 확인
    await waitFor(() => {
      expect(screen.getByText('당월 누적 매출')).toBeDefined();
    });
  });
});
