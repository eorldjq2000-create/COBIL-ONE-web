// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { SerialLedgerContent } from '../SerialLedgerContent';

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

describe('SerialLedgerContent UI (v2)', () => {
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

  it('renders inventory-serials list with listColumns and rejects phantom columns', async () => {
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
          rows: [{ id: 'item-1', row_version: 1, sku: 'SKU-SER-01', name: '시리얼품목' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/inventory-lots')) {
        return jsonResponse({
          rows: [{ id: 'lot-1', row_version: 1, lot_no: 'LOT-2026-X' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/inventory-serials')) {
        return jsonResponse({
          rows: [{
            id: 'ser-1',
            row_version: 1,
            item_id: 'item-1',
            serial_no: 'SN-2026-0001',
            lot_id: 'lot-1',
            status: 'AVAILABLE',
            phantom_field: 'PHANTOM_SERIAL_COL',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<SerialLedgerContent />);

    await waitFor(() => {
      expect(screen.getByText('SN-2026-0001')).toBeDefined();
    });
    expect(screen.getByText('시리얼품목')).toBeDefined();
    expect(screen.getByText('LOT-2026-X')).toBeDefined();
    expect(screen.getAllByText('AVAILABLE').length).toBeGreaterThan(0);
    expect(screen.queryByText('PHANTOM_SERIAL_COL')).toBeNull();

    // modal click
    fireEvent.click(screen.getByText('시리얼 상세'));
    expect(screen.getByRole('dialog')).toBeDefined();
    fireEvent.click(screen.getByText('닫기'));
  });
});
