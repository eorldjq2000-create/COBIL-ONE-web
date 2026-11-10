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

  beforeEach(() => {
    vi.clearAllMocks();
    lastReviewHeaders = {};
    lastReviewStatus = 0;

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
              {
                date: '2026-11-10',
                status: 'OK',
                docs: [
                  {
                    id: '2026-11-10_user-01',
                    data: {
                      uid: 'user-01',
                      events: [{ t: Date.now(), p: '/hr/staff', ip: '192.168.1.1', n: 1 }],
                    },
                  },
                ],
              },
            ],
            anomalies: [],
          }),
        };
      }

      if (urlStr.includes('/api/v2/operations/access-log-reviews')) {
        lastReviewHeaders = headers instanceof Headers ? Object.fromEntries(headers.entries()) : headers;
        lastReviewStatus = 201;
        return {
          ok: true,
          status: 201,
          json: async () => ({ success: true, id: 'rev-1' }),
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

    cleanup();

    render(
      <AccessLogReviewPanel
        period={{ from: '2026-11-01', to: '2026-11-10' }}
        anomalies={[]}
        onReviewed={vi.fn()}
      />
    );

    const submitBtn = screen.getByRole('button', { name: /점검 완료 기록/ });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(lastReviewStatus).toBe(201);
      const idempKey = lastReviewHeaders['Idempotency-Key'] || lastReviewHeaders['idempotency-key'];
      expect(idempKey).toBeDefined();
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
