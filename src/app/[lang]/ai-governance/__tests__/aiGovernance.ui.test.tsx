import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import AiGovernanceContent from '../components/AiGovernanceContent';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

let currentAppUser: any = { company_code: 'COMP-A', role: 'admin', uid: 'user-1' };
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: currentAppUser, currentViewBranchId: null }),
}));

describe('AI Governance UI Tests (v2 Compliance)', () => {
  let restoreAuth: (() => void) | null = null;
  let mockFetch: any;

  beforeEach(() => {
    vi.clearAllMocks();
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (headers.get('x-company-id') !== 'COMP-A') {
        return new Response(JSON.stringify({ error: 'FORBIDDEN' }), { status: 403 });
      }

      if (url.includes('/api/v2/ai/usage') && method === 'GET') {
        return new Response(
          JSON.stringify({
            balance: 50000,
            currentMonth: '2026-11',
            monthlyUsageByFeature: {
              summarize: 1200,
              ai_advanced: 3400,
              journal_ocr: 800,
              card_ocr: 600,
              total: 6000,
            },
            recentLogs: [
              {
                id: 'log-1',
                feature: 'summarize',
                tokens: 500,
                userName: '관리자',
                created_at: '2026-11-10T12:00:00Z',
                month: '2026-11',
              },
            ],
            isCompanyWide: true,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });
    global.fetch = mockFetch;
  });

  afterEach(() => {
    cleanup();
    if (restoreAuth) restoreAuth();
  });

  it('should load AI usage from /api/v2/ai/usage and display token balance', async () => {
    render(<AiGovernanceContent />);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/ai/usage', expect.anything());
    });

    expect(screen.getByText('AI 잔여 토큰')).toBeDefined();
    expect(screen.getByText('이번 달 기능별 사용량')).toBeDefined();
  });

  it('should display feature-specific token usages and recent logs', async () => {
    render(<AiGovernanceContent />);

    await waitFor(() => {
      expect(screen.getByText('50,000 Tokens')).toBeDefined();
    });

    expect(screen.getByText('6,000 Tokens')).toBeDefined();
    expect(screen.getByText('1,200 T')).toBeDefined();
    expect(screen.getByText('3,400 T')).toBeDefined();
    expect(screen.getByText('800 T')).toBeDefined();
    expect(screen.getByText('600 T')).toBeDefined();
    expect(screen.getByText('관리자')).toBeDefined();
  });

  it('should safely fallback when server returns raw v2 summary without enriched fields', async () => {
    mockFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const headers = new Headers(init?.headers);
      if (headers.get('x-company-id') !== 'COMP-A') {
        return new Response(JSON.stringify({ error: 'FORBIDDEN' }), { status: 403 });
      }
      if (url.includes('/api/v2/ai/usage')) {
        return new Response(
          JSON.stringify({
            total_requests: 10,
            total_input_tokens: '2500',
            total_output_tokens: '1500',
            total_cost_krw: '200',
            by_model: { 'gemini-1.5-pro': { requests: 10, input_tokens: '2500', output_tokens: '1500', cost_krw: '200' } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });

    render(<AiGovernanceContent />);

    await waitFor(() => {
      expect(screen.getByText('4,000 Tokens')).toBeDefined();
    });
    expect(screen.getByText('10,000 Tokens')).toBeDefined();
  });
});
