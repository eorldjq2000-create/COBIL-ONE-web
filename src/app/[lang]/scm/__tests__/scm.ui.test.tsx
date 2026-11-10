// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { ScmDashboardContent } from '../components/ScmDashboardContent';
import { ParcelTrackingModal } from '@/components/common/ParcelTrackingModal';

vi.mock('@/contexts/LanguageContext', () => {
  const t = (key: string) => key;
  return { useLanguage: () => ({ t, lang: 'ko' }) };
});

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_A' },
    currentViewBranchId: null,
  }),
}));

vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => ({ isDemoMode: false }),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const apiFetch = vi.fn();
vi.mock('@/lib/apiClient', () => ({
  useApiClient: () => apiFetch,
  apiFetch: (...args: any[]) => apiFetch(...args),
}));

describe('SCM Dashboard UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    apiFetch.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('loads KPI metrics from v2 resources with only listColumns keys', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/api/v2/r/shipments')) {
        return jsonResponse({
          rows: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              document_no: 'SHP-2026-001',
              carrier_id: '22222222-2222-4222-8222-222222222222',
              sales_order_id: '33333333-3333-4333-8333-333333333333',
              tracking_no: 'TRACK-12345',
              shipped_at: '2026-11-08T09:00:00Z',
              delivered_at: null,
              status: 'SHIPPED',
              fabricated_extra_column: 'SHOULD_NOT_APPEAR_ON_SCREEN',
            },
          ],
        });
      }
      if (url.includes('/api/v2/r/sales-returns')) {
        return jsonResponse({
          rows: [{ id: '44444444-4444-4444-8444-444444444444', status: 'REQUESTED' }],
        });
      }
      if (url.includes('/api/v2/r/quality-claims')) {
        return jsonResponse({
          rows: [{ id: '55555555-5555-4555-8555-555555555555', status: 'RECEIVED' }],
        });
      }
      if (url.includes('/api/v2/r/purchase-orders')) {
        return jsonResponse({
          rows: [
            { id: '66666666-6666-4666-8666-666666666666', status: 'ISSUED' },
            { id: '77777777-7777-4777-8777-777777777777', status: 'PARTIALLY_RECEIVED' },
            { id: '88888888-8888-4888-8888-888888888888', status: 'DRAFT' },
          ],
          limit: 100, offset: 0,
        });
      }
      return jsonResponse({ rows: [] });
    });

    render(<ScmDashboardContent />);

    await waitFor(() => {
      expect(screen.getByText('스마트 SCM & 물류 메인 대시보드')).toBeDefined();
      expect(screen.getByText('2건')).toBeDefined();
    });

    // Fabricated column check:
    expect(screen.queryByText('SHOULD_NOT_APPEAR_ON_SCREEN')).toBeNull();
  });

  it('배송 추적 모달 열람 시 GET /api/v2/r/carriers를 통해 택배사 목록을 조회한다', async () => {
    apiFetch.mockImplementation(async (url: string) => {
      if (url.includes('/api/v2/r/carriers')) {
        return jsonResponse({
          rows: [
            { id: '11111111-1111-4111-8111-111111111111', code: 'cjlogistics', status: 'ACTIVE' },
          ],
        });
      }
      return jsonResponse({ rows: [] }, 404);
    });

    render(<ParcelTrackingModal onClose={vi.fn()} />);

    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(expect.stringContaining('/api/v2/r/carriers'));
    });
  });
});
