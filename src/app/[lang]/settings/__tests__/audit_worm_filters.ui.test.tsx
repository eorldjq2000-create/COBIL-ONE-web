import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import AuditLogsContent from '../audit-logs/components/AuditLogsContent';
import WormComplianceContent from '../compliance/worm/components/WormComplianceContent';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { toast } from 'sonner';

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

describe('PGR46-AWFX: 감사로그 필터 및 WORM 무결성 UI 시험', () => {
  let restoreAuth: (() => void) | null = null;
  let mockFetch: ReturnType<typeof vi.fn>;
  let auditUrls: string[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    auditUrls = [];

    restoreAuth = setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'mock-valid-token' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });

    mockFetch = vi.fn().mockImplementation(async (url: string) => {
      const urlStr = String(url);

      if (urlStr.includes('/api/v2/r/branches')) {
        return {
          ok: true,
          status: 200,
          json: async () => [{ id: 'b-1', name: '본사' }],
        };
      }

      if (urlStr.includes('/api/v2/operations/audit')) {
        auditUrls.push(urlStr);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            events: [
              {
                id: 'w-1',
                action: 'CREATE',
                resource_type: 'SalesOrders',
                resource_id: 'SO-101',
                actor_id: 'user-01',
                occurred_at: '2026-11-10T10:00:00Z',
                after_hash_hex: 'abcd',
                diff_summary: '{"secret":"123"}',
              },
              {
                id: 'w-2',
                action: 'UPDATE',
                resource_type: 'SalesOrders',
                resource_id: 'SO-102',
                actor_id: 'user-02',
                occurred_at: '2026-11-10T11:00:00Z',
                after_hash_hex: null,
                diff_summary: '{"secret":"456"}',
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

  it('지점을 고르면 branch_id 가 요청에 실린다', async () => {
    render(<AuditLogsContent />);

    const selects = await screen.findAllByRole('combobox');
    const select = selects[0];
    // find option '본사'
    await waitFor(() => {
      expect(screen.getByRole('option', { name: '본사' })).toBeDefined();
    });

    fireEvent.change(select, { target: { value: 'b-1' } });

    await waitFor(() => {
      const lastAuditUrl = auditUrls[auditUrls.length - 1];
      expect(lastAuditUrl).toContain('branch_id=b-1');
    });
  });

  it('검색어는 q 로 보낸다', async () => {
    render(<AuditLogsContent />);

    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'JE-0042' } });

    await waitFor(() => {
      const lastAuditUrl = auditUrls[auditUrls.length - 1];
      expect(lastAuditUrl).toContain('q=JE-0042');
      expect(lastAuditUrl).not.toContain('actor_id=');
    });
  });

  it('WORM 체크섬은 after_hash_hex 만 보여준다', async () => {
    render(<WormComplianceContent />);

    await waitFor(() => {
      expect(screen.getByText('abcd')).toBeDefined();
    });

    expect(screen.queryByText('{"secret":"123"}')).toBeNull();
    expect(screen.queryByText('{"secret":"456"}')).toBeNull();

    // 두 번째 행 체크섬 칸은 '-'
    expect(screen.getByText('-')).toBeDefined();
  });

  it('WORM 조회 실패 시 toast.error', async () => {
    mockFetch.mockImplementation(async (url: string) => {
      if (String(url).includes('/api/v2/operations/audit')) {
        return {
          ok: false,
          status: 500,
          json: async () => ({ error: { message: 'Server error' } }),
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    });

    render(<WormComplianceContent />);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledTimes(1);
      expect(toast.error).toHaveBeenCalledWith('감사 로그를 불러오지 못했습니다.');
    });
  });
});
