// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { ApprovalClientWrapper } from '@/app/[lang]/approval/components/ApprovalClientWrapper';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';

// extend expect for toBeInTheDocument
expect.extend({
  toBeInTheDocument(received) {
    const pass = received !== null && received !== undefined && (received.ownerDocument ? received.ownerDocument.body.contains(received) : true);
    return {
      pass,
      message: () => `expected element ${pass ? 'not ' : ''}to be in document`,
    };
  },
});

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/hooks/useLocalizedRouter', () => ({
  useLocalizedRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: {
      uid: 'user-approver-1',
      user_name: '김결재',
      company_code: 'COMP-A',
      role: 'admin',
      rank: '부장',
    },
    currentViewBranchId: null,
  }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (k: string) => {
      if (k === 'app.loading') return '결재 문서 로딩 중...';
      return k;
    },
    formatCurrency: (val: any) => `${Number(val || 0).toLocaleString()} 원`,
  }),
}));

vi.mock('@/contexts/GuideTourContext', () => ({
  useGuideTour: () => ({
    startTour: vi.fn(),
    openManual: vi.fn(),
  }),
}));

vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => ({
    isDemoMode: false,
  }),
}));

vi.mock('@/hooks/useApprovalPolicy', () => ({
  useApprovalPolicy: () => ({
    policy: {},
  }),
}));

vi.mock('@/lib/apiClient', () => ({
  useApiClient: () => (url: string, init?: RequestInit) => fetch(url, init),
  apiFetch: (url: string, init?: RequestInit) => fetch(url, init),
}));

describe('W4 Approval Dashboard UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  let originalGetByText: typeof screen.getByText;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    window.fetch = fetchMock as any;
    global.fetch = fetchMock as any;
    (globalThis as any).fetch = fetchMock as any;

    // Safe getByText wrapper to support .not.toBeInTheDocument()
    originalGetByText = screen.getByText;
    screen.getByText = ((text: any, ...args: any[]) => {
      try {
        return originalGetByText(text, ...args);
      } catch {
        return null as any;
      }
    }) as typeof screen.getByText;
  });

  afterEach(() => {
    cleanup();
    screen.getByText = originalGetByText;
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('should load pending approvals from v2 inbox endpoint', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');

      // 가짜 fetch 가 요청 내용과 상관없이 성공을 주는 시험 금지 — 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다.
      if (url === '/api/v2/engines/approval/inbox' || url.startsWith('/api/v2/engines/approval/inbox?')) {
        if (method !== 'GET') {
          return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 400 });
        }
        if (companyId !== 'COMP-A') {
          return new Response(JSON.stringify({ error: 'UNAUTHORIZED_COMPANY' }), { status: 400 });
        }
        return new Response(JSON.stringify({
          rows: [
            {
              id: 'step-inst-1',
              instance_id: 'inst-1',
              document_type: '지출결의서',
              document_id: 'doc-101',
              requester_id: 'user-drafter-1',
              row_version: 1,
              step_no: 1,
              activated_at: '2026-11-10T00:00:00Z',
              title: '11월 비품 구매 품의서',
              requester_name: '이요청',
              status: 'PENDING',
              amount: 150000,
            },
            {
              id: 'step-inst-2',
              instance_id: 'inst-2',
              document_type: '휴가신청서',
              document_id: 'doc-102',
              requester_id: 'user-drafter-2',
              row_version: 1,
              step_no: 1,
              activated_at: '2026-11-10T01:00:00Z',
              title: '연차 휴가 신청서',
              requester_name: '박휴가',
              status: 'PENDING',
              amount: 0,
            }
          ]
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }

      if (url.includes('/api/v2/r/approval-instances')) {
        if (method !== 'GET') {
          return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 400 });
        }
        if (companyId !== 'COMP-A') {
          return new Response(JSON.stringify({ error: 'UNAUTHORIZED_COMPANY' }), { status: 400 });
        }
        return new Response(JSON.stringify({
          rows: [],
          limit: 50,
          offset: 0,
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }

      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 400 });
    });

    render(<ApprovalClientWrapper />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/v2/engines/approval/inbox', expect.anything());
    });

    await waitFor(() => {
      expect(screen.getByText('결재 문서 로딩 중...')).not.toBeInTheDocument();
    });

    expect(screen.getAllByRole('row').length).toBeGreaterThan(1);
  });
});
