// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import StockBalancesPanel from '../StockBalancesPanel';
import StockMovementsPanel from '../StockMovementsPanel';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', role: 'admin', company_code: 'COMP' }, currentViewBranchId: null }),
}));

vi.mock('@/lib/v2/realtime', () => ({
  subscribeCompanyChanges: () => () => {},
}));

describe('Stock Panels UI (v2)', () => {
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

  it('renders stock-balances with listColumns and rejects phantom columns', async () => {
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
      if (url.includes('/api/v2/r/items')) {
        return jsonResponse({
          rows: [{ id: 'item-1', row_version: 1, sku: 'SKU-BAL-01', name: '잔액확인품목', safety_stock_qty: '5' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/warehouses')) {
        return jsonResponse({
          rows: [{ id: 'wh-1', row_version: 1, code: 'WH-01', name: '인천창고' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/stock-locations')) {
        return jsonResponse({
          rows: [{ id: 'loc-1', row_version: 1, warehouse_id: 'wh-1', code: 'LOC-A', name: '구역A', location_type: 'INTERNAL' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/stock-balances')) {
        return jsonResponse({
          rows: [{
            id: 'bal-1',
            row_version: 1,
            item_id: 'item-1',
            warehouse_id: 'wh-1',
            location_id: 'loc-1',
            on_hand: '150.000000',
            reserved: '10.000000',
            hold: '0.000000',
            phantom_field: 'PHANTOM_BALANCE_COL',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<StockBalancesPanel />);

    await waitFor(() => {
      expect(screen.getByText('잔액확인품목')).toBeDefined();
    });
    expect(screen.getByText('SKU-BAL-01')).toBeDefined();
    expect(screen.getByText('인천창고')).toBeDefined();
    expect(screen.getByText('구역A')).toBeDefined();
    expect(screen.getByText('150.000000')).toBeDefined();
    expect(screen.getByText('10.000000')).toBeDefined();
    expect(screen.queryByText('PHANTOM_BALANCE_COL')).toBeNull();
  });

  it('renders stock-movements with listColumns and rejects phantom columns', async () => {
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
      if (url.includes('/api/v2/r/items')) {
        return jsonResponse({
          rows: [{ id: 'item-1', row_version: 1, sku: 'SKU-MOV-01', name: '이동확인품목' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/stock-locations')) {
        return jsonResponse({
          rows: [{ id: 'loc-1', row_version: 1, warehouse_id: 'wh-1', code: 'LOC-A', name: '구역A', location_type: 'INTERNAL' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/stock-movements')) {
        return jsonResponse({
          rows: [{
            id: 'mov-1',
            row_version: 1,
            movement_no: 'MOV-2026-001',
            item_id: 'item-1',
            from_location_id: null,
            to_location_id: 'loc-1',
            quantity: '50.000000',
            movement_date: '2026-11-08',
            movement_type: 'IN',
            source_type: 'RECEIPT',
            phantom_field: 'PHANTOM_MOVEMENT_COL',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<StockMovementsPanel />);

    await waitFor(() => {
      expect(screen.getByText('MOV-2026-001')).toBeDefined();
    });
    expect(screen.getByText('이동확인품목')).toBeDefined();
    expect(screen.getByText('50.000000')).toBeDefined();
    expect(screen.getByText('IN')).toBeDefined();
    expect(screen.getByText('구역A')).toBeDefined();
    expect(screen.queryByText('PHANTOM_MOVEMENT_COL')).toBeNull();
  });
});
