// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import EstimatesContent from '../components/EstimatesContent';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_A' },
    currentViewBranchId: null,
  }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

describe('Estimates UI (v2)', () => {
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

  it('renders sales-quotations and parties with listColumns keys and verifies fabricated column rejection', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.includes('/api/v2/r/parties')) {
        return jsonResponse({
          rows: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              party_code: 'PT-001',
              legal_name: '대한상사(주)',
              trade_name: '대한상사',
              tax_number: '1234567890',
            },
          ],
        });
      }
      if (url.includes('/api/v2/r/items')) {
        return jsonResponse({
          rows: [
            {
              id: '22222222-2222-4222-8222-222222222222',
              sku: 'ITEM-001',
              name: '표준 볼트',
            },
          ],
        });
      }
      if (url.includes('/api/v2/r/sales-quotations') && !url.includes('lines')) {
        return jsonResponse({
          rows: [
            {
              id: '33333333-3333-4333-8333-333333333333',
              document_no: 'EST-2026-001',
              party_id: '11111111-1111-4111-8111-111111111111',
              quotation_date: '2026-11-08',
              valid_until: '2026-12-08',
              total_supply_krw: '500000',
              total_tax_krw: '50000',
              total_amount_krw: '550000',
              currency_code: 'KRW',
              status: 'DRAFT',
              fabricated_client_text: 'FABRICATED_TEXT_REJECT',
            },
          ],
        });
      }
      if (url.includes('/api/v2/r/sales-quotation-lines')) {
        return jsonResponse({
          rows: [
            {
              id: '44444444-4444-4444-8444-444444444444',
              quotation_id: '33333333-3333-4333-8333-333333333333',
              line_no: 1,
              item_id: '22222222-2222-4222-8222-222222222222',
              quantity: '10',
              unit_price: '55000',
            },
          ],
        });
      }
      return jsonResponse({ rows: [] });
    });

    render(<EstimatesContent />);

    await waitFor(() => {
      expect(screen.getByText('EST-2026-001')).toBeDefined();
      expect(screen.getByText('대한상사(주)')).toBeDefined();
    });

    // Fabricated key must not appear
    expect(screen.queryByText('FABRICATED_TEXT_REJECT')).toBeNull();

    // Click document_no to open detail modal
    fireEvent.click(screen.getByText('EST-2026-001'));

    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeDefined();
      expect(screen.getByText(/표준 볼트/)).toBeDefined();
    });
  });
});
