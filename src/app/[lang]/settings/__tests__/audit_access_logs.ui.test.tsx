import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import AccessLogsContent from '../access-logs/components/AccessLogsContent';
import { AccessLogReviewPanel } from '../access-logs/components/AccessLogReviewPanel';
import AuditLogsContent from '../audit-logs/components/AuditLogsContent';
import WormComplianceContent from '../compliance/worm/components/WormComplianceContent';
import { setAuthProviderForTest } from '@/lib/v2/auth';

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (str: string) => str }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: {
      uid: 'test-admin-uid',
      company_code: 'TEST_COMP',
      company_id: '11111111-1111-1111-1111-111111111111',
      role: 'master',
    },
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('Audit and Access Logs v2 UI Flow Tests', () => {
  let restoreAuth: (() => void) | null = null;
  let mockFetch: ReturnType<typeof vi.fn>;
  let lastReviewHeaders: Record<string, string> = {};
  let lastReviewStatus = 0;
  let lastReviewBody: any = null;

  beforeEach(() => {
    vi.clearAllMocks();
    lastReviewHeaders = {};
    lastReviewStatus = 0;
    lastReviewBody = null;

    restoreAuth = setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'mock-valid-token' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });

    mockFetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const urlStr = String(url);
      const headers = (init?.headers || {}) as Record<string, string>;

      if (urlStr.includes('/api/v2/operations/access-logs')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            access_logs: [
              {
                id: 'acc-1',
                actor_id: 'user-01',
                access_type: 'VIEW',
                resource_type: 'hr.staff',
                occurred_at: '2026-11-10T10:00:00Z',
              },
            ],
            days: [
              { date: '2026-11-03', count: 2, status: 'OK' },
              { date: '2026-11-02', count: 0, status: 'NO_RECORDS' },
            ],
            anomalies: [
              { type: 'OFF_HOURS', date: '2026-11-03', uid: 'u-x', count: 1 },
            ],
          }),
        };
      }

      if (urlStr.includes('/api/v2/operations/access-log-reviews')) {
        lastReviewHeaders = headers instanceof Headers ? Object.fromEntries(headers.entries()) : headers;
        lastReviewStatus = 201;
        lastReviewBody = init?.body ? JSON.parse(String(init.body)) : null;
        return {
          ok: true,
          status: 201,
          json: async () => ({ access_log_review: { id: 'r1' } }),
        };
      }

      if (urlStr.includes('/api/v2/operations/audit')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            events: [
              {
                id: 'evt-1',
                actor_id: 'user-01',
                action: 'CREATE',
                resource_type: 'SalesOrders',
                resource_id: 'SO-101',
                occurred_at: '2026-11-10T10:00:00Z',
              },
            ],
          }),
        };
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({}),
      };
    });

    global.fetch = mockFetch as any;
  });

  afterEach(() => {
    cleanup();
    if (restoreAuth) restoreAuth();
  });

  it('should fetch access logs from v2 and submit review with idempotency key', async () => {
    render(<AccessLogsContent />);
    const searchBtn = screen.getByRole('button', { name: /조회/ });
    fireEvent.click(searchBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v2/operations/access-logs'),
        expect.anything()
      );
    });

    await waitFor(() => {
      expect(screen.getByText('일자별 기록 상태')).toBeDefined();
      expect(screen.getByText('기록 없음')).toBeDefined();
      expect(screen.getByText(/이상징후 발견/)).toBeDefined();
    });

    cleanup();

    const mockAnomalies = [{ type: 'OFF_HOURS', date: '2026-11-03', uid: 'u-x', count: 1 }];

    render(
      <AccessLogReviewPanel
        period={{ from: '2026-11-01', to: '2026-11-10' }}
        anomalies={mockAnomalies}
        onReviewed={vi.fn()}
      />
    );

    const submitBtn = screen.getByRole('button', { name: /점검 완료 기록/ });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(lastReviewStatus).toBe(201);
      const idempKey = lastReviewHeaders['Idempotency-Key'] || lastReviewHeaders['idempotency-key'];
      expect(idempKey).toBeDefined();
      expect(lastReviewBody?.findings).toEqual(mockAnomalies);
    });
  });

  it('should fetch audit logs from v2 operations audit endpoint', async () => {
    render(<AuditLogsContent />);
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v2/operations/audit'),
        expect.anything()
      );
    });
  });

  it('should fetch worm compliance logs from v2 operations audit endpoint', async () => {
    render(<WormComplianceContent />);
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v2/operations/audit'),
        expect.anything()
      );
    });
  });
});
