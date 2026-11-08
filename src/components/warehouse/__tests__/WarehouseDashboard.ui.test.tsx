// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import WarehouseDashboardContent from '../WarehouseDashboardContent';
import WarehouseDetailView from '../WarehouseDetailView';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', role: 'admin', company_code: 'COMP' }, currentViewBranchId: null }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

vi.mock('@/lib/v2/realtime', () => ({
  subscribeCompanyChanges: () => () => {},
}));

describe('WarehouseDashboard & Detail UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  const whId = '55555555-5555-4555-8555-555555555555';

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

  it('renders warehouse dashboard with listColumns and rejects phantom columns', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{
            companyId: '11111111-1111-4111-8111-111111111111',
            status: 'ACTIVE',
            validFrom: '2020-01-01',
            validTo: null,
          }],
        });
      }
      if (url.includes('/api/v2/r/warehouses')) {
        return jsonResponse({
          rows: [{ id: whId, row_version: 1, code: 'WH-MAIN', name: '메인창고', warehouse_type: 'INTERNAL', phantom_field: 'PHANTOM_WH_COL' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/stock-balances')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      if (url.includes('/api/v2/r/items')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      if (url.includes('/api/v2/r/stock-locations')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      if (url.includes('/api/v2/r/inventory-valuation-layers')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      if (url.includes('/api/v2/r/abc-xyz-analyses')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    render(<WarehouseDashboardContent />);

    await waitFor(() => {
      expect(screen.getByText('메인창고 (WH-MAIN)')).toBeDefined();
    });
    expect(screen.getByText('재고 대시보드')).toBeDefined();
    expect(screen.queryByText('PHANTOM_WH_COL')).toBeNull();
  });

  it('renders warehouse detail view with locations and pending indicators', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{
            companyId: '11111111-1111-4111-8111-111111111111',
            status: 'ACTIVE',
            validFrom: '2020-01-01',
            validTo: null,
          }],
        });
      }
      if (url.includes(`/api/v2/r/warehouses/${whId}`)) {
        return jsonResponse({
          id: whId, row_version: 1, code: 'WH-MAIN', name: '메인창고', warehouse_type: 'INTERNAL',
        });
      }
      if (url.includes('/api/v2/r/stock-locations')) {
        return jsonResponse({
          rows: [{ id: 'loc-1', row_version: 1, warehouse_id: whId, code: 'LOC-1', name: '보관선반1', location_type: 'INTERNAL' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/stock-balances') || url.includes('/api/v2/r/items') || url.includes('/api/v2/r/warehouses')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    render(<WarehouseDetailView listId={whId} />);

    await waitFor(() => {
      expect(screen.getByText('메인창고 (WH-MAIN)')).toBeDefined();
    });
    expect(screen.getByText('보관선반1 (LOC-1)')).toBeDefined();
    expect(screen.getByText('보관위치 관리')).toBeDefined();
  });
});
