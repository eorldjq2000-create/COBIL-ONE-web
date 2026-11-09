// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import BranchTransferContent from '../BranchTransferContent';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_01' },
    currentViewBranchId: null,
  }),
}));

vi.mock('@/lib/v2/realtime', () => ({
  subscribeCompanyChanges: () => () => {},
}));

describe('BranchTransferContent UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('renders branch transfer page with inline form and movements panel', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/r/items')) {
        return jsonResponse({
          rows: [{ id: 'item-1', row_version: 1, sku: 'SKU-01', name: '자재 1', tracking_type: 'NONE' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/stock-locations')) {
        return jsonResponse({
          rows: [{ id: 'loc-1', row_version: 1, warehouse_id: 'wh-1', code: 'LOC-1', name: '위치 1', location_type: 'INTERNAL' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/stock-movements')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    render(<BranchTransferContent />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '창고 재고이동' })).toBeDefined();
    });

    // Inline form elements are directly accessible
    expect(screen.getByLabelText('품목')).toBeDefined();
    expect(screen.getByLabelText('출발 위치')).toBeDefined();
    expect(screen.getByLabelText('도착 위치')).toBeDefined();
    expect(screen.getByLabelText('이동 수량')).toBeDefined();
    expect(screen.getByRole('button', { name: '재고 이동 실행' })).toBeDefined();
    expect(screen.queryByText('창고 간 재고 이동 요청은 준비 중입니다.')).toBeNull();
  });
});
