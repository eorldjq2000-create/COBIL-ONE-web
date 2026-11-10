// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import MicroStopChart from '../MicroStopChart';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: {
      uid: 'u1',
      company_code: 'COMP_TEST',
      role: 'admin',
      permissions: ['canViewProduction'],
    },
  }),
}));

vi.mock('@/utils/permissions', () => ({
  hasPermission: () => true,
}));

vi.mock('recharts', async () => {
  const actual = await vi.importActual<any>('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: any) => <div data-testid="responsive-container">{children}</div>,
  };
});

describe('MicroStopChart UI (v2)', () => {
  const mockFetch = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('should fetch downtime-events from v2 endpoint and render chart', async () => {
    mockFetch.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);

      if (url.includes('/api/v2/r/downtime-events')) {
        if (method !== 'GET') {
          return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 405 });
        }
        if (headers.get('x-company-id') !== 'COMP_TEST') {
          return new Response(JSON.stringify({ error: 'BAD_REQUEST' }), { status: 400 });
        }
        return jsonResponse({
          rows: [
            {
              id: 'dt-1',
              started_at: '2026-11-10T10:00:00.000Z',
              ended_at: '2026-11-10T10:00:45.000Z',
              reason_code: '센서 일시 오인식',
            },
          ],
          limit: 12,
          offset: 0,
        });
      }
      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });

    render(<MicroStopChart />);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v2/r/downtime-events'),
        expect.anything()
      );
    });

    expect(screen.getByText('설비 초미세 정지(Micro-stops) 손실 분석')).toBeDefined();
    expect(screen.getByText('미세 정지 감지 로그가 집계되고 있습니다.')).toBeDefined();
  });
});
