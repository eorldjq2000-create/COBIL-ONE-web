// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import SalesContractsPage from '../page';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_A' },
    currentViewBranchId: null,
  }),
}));

const mockPush = vi.fn();
let currentUrlSearch = '';

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
  useSearchParams: () => ({
    get: (k: string) => {
      const sp = new URLSearchParams(currentUrlSearch);
      return sp.get(k);
    },
  }),
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

describe('Sales Contracts UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    mockPush.mockReset();
    currentUrlSearch = '';
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('renders sales-contracts list from v2 with parties mapping and rejects fabricated keys', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/api/v2/r/parties')) {
        return jsonResponse({
          rows: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              party_code: 'PT-001',
              legal_name: '명성기계(주)',
              trade_name: '명성기계',
              tax_number: '1234567890',
            },
          ],
        });
      }
      if (url.includes('/api/v2/r/sales-contracts')) {
        return jsonResponse({
          rows: [
            {
              id: '55555555-5555-4555-8555-555555555555',
              document_no: 'SC-2026-901',
              party_id: '11111111-1111-4111-8111-111111111111',
              quotation_id: null,
              starts_on: '2026-11-01',
              ends_on: '2027-10-31',
              status: 'DRAFT',
              fabricated_fake_client: 'FABRICATED_CLIENT_REJECT',
            },
          ],
        });
      }
      return jsonResponse({ rows: [] });
    });

    render(<SalesContractsPage />);

    await waitFor(() => {
      expect(screen.getAllByText('SC-2026-901').length).toBeGreaterThan(0);
      expect(screen.getAllByText('명성기계(주)').length).toBeGreaterThan(0);
    });

    // Fabricated key must not appear
    expect(screen.queryByText('FABRICATED_CLIENT_REJECT')).toBeNull();

    // Click contract to navigate
    fireEvent.click(screen.getAllByText('SC-2026-901')[0]);
    expect(mockPush).toHaveBeenCalledWith('/ko/orders/sales-contracts?id=55555555-5555-4555-8555-555555555555');
  });

  it('ContractDetail renders quotation document_no instead of uuid, or fallback 견적 보기', async () => {
    currentUrlSearch = 'id=55555555-5555-4555-8555-555555555555';
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/api/v2/r/parties')) {
        return jsonResponse({
          rows: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              party_code: 'PT-001',
              legal_name: '명성기계(주)',
            },
          ],
        });
      }
      if (url.includes('/api/v2/r/sales-contracts/55555555-5555-4555-8555-555555555555')) {
        return jsonResponse({
          id: '55555555-5555-4555-8555-555555555555',
          document_no: 'SC-2026-901',
          party_id: '11111111-1111-4111-8111-111111111111',
          quotation_id: '99999999-9999-4999-8999-999999999999',
          starts_on: '2026-11-01',
          ends_on: '2027-10-31',
          status: 'ACTIVE',
        });
      }
      if (url.includes('/api/v2/r/sales-quotations/99999999-9999-4999-8999-999999999999')) {
        return jsonResponse({
          id: '99999999-9999-4999-8999-999999999999',
          document_no: 'QT-2026-777',
        });
      }
      return jsonResponse({ rows: [] });
    });

    render(<SalesContractsPage />);

    await waitFor(() => {
      expect(screen.getAllByText('SC-2026-901').length).toBeGreaterThan(0);
      expect(screen.getAllByText('QT-2026-777').length).toBeGreaterThan(0);
    });

    // UUID must not be shown on screen
    expect(screen.queryByText('99999999-9999-4999-8999-999999999999')).toBeNull();
  });
});
