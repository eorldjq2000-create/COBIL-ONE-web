// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import ShortsContent from '../components/ShortsContent';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', role: 'admin', company_code: 'COMP' }, currentViewBranchId: null }),
}));

vi.mock('@/lib/v2/realtime', () => ({
  subscribeCompanyChanges: () => () => {},
}));

describe('ShortsContent UI (v2)', () => {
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

  it('renders shorts page with stock-balances and pending banner, rejects phantom columns', async () => {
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
          rows: [{ id: 'item-1', row_version: 1, sku: 'SKU-S-01', name: '부족품목' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/warehouses') || url.includes('/api/v2/r/stock-locations')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      if (url.includes('/api/v2/r/stock-balances')) {
        return jsonResponse({
          rows: [{
            id: 'bal-1',
            row_version: 1,
            item_id: 'item-1',
            location_id: 'loc-1',
            on_hand: '2.000000',
            reserved: '0.000000',
            hold: '0.000000',
            phantom_field: 'PHANTOM_SHORTS_COL',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<ShortsContent />);

    await waitFor(() => {
      expect(screen.getByText('부족품목')).toBeDefined();
    });
    expect(screen.getByText('부족재고')).toBeDefined();
    expect(screen.getByText('부족재고 집계·구매요청 만들기는 준비 중입니다.')).toBeDefined();
    expect(screen.getByText('2.000000')).toBeDefined();
    expect(screen.queryByText('PHANTOM_SHORTS_COL')).toBeNull();
  });
});
