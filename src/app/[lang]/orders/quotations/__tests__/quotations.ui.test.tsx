// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import QuotationsPage from '../page';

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
vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

describe('Quotations UI (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    mockPush.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('renders quotation list, rejects fabricated columns, and converts to contract with Idempotency-Key', async () => {
    const postRequests: Array<{ url: string; headers: Headers; body: any }> = [];

    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = init?.method || 'GET';

      if (method === 'POST') {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        const headers = new Headers(init?.headers);
        postRequests.push({ url, headers, body });

        if (url.includes('/api/v2/r/sales-contracts')) {
          return jsonResponse({
            id: '55555555-5555-4555-8555-555555555555',
            document_no: 'SC-2026-001',
            party_id: body.party_id,
            quotation_id: body.quotation_id,
            starts_on: body.starts_on,
            ends_on: body.ends_on,
            status: 'DRAFT',
          });
        }
      }

      if (url.includes('/api/v2/r/parties')) {
        return jsonResponse({
          rows: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              party_code: 'PT-001',
              legal_name: '한일정밀(주)',
              trade_name: '한일정밀',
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
              sku: 'SKU-BOLT',
              name: '강화 볼트',
            },
          ],
        });
      }
      if (url.includes('/api/v2/r/sales-quotations')) {
        return jsonResponse({
          rows: [
            {
              id: '33333333-3333-4333-8333-333333333333',
              document_no: 'QT-2026-088',
              party_id: '11111111-1111-4111-8111-111111111111',
              quotation_date: '2026-11-08',
              valid_until: '2026-12-08',
              total_supply_krw: '1000000',
              total_tax_krw: '100000',
              total_amount_krw: '1100000',
              currency_code: 'KRW',
              status: 'ACCEPTED',
              fabricated_badge_name: 'FABRICATED_BADGE_REJECT',
            },
          ],
        });
      }
      return jsonResponse({ rows: [] });
    });

    render(<QuotationsPage />);

    await waitFor(() => {
      expect(screen.getByText('QT-2026-088')).toBeDefined();
      expect(screen.getByText('한일정밀(주)')).toBeDefined();
    });

    // Fabricated column check:
    expect(screen.queryByText('FABRICATED_BADGE_REJECT')).toBeNull();

    // Click '계약 기본정보 등록'
    const convertBtn = screen.getByRole('button', { name: '계약 기본정보 등록' });
    fireEvent.click(convertBtn);

    await waitFor(() => {
      expect(screen.getByText(/계약 기본정보 등록 · QT-2026-088/)).toBeDefined();
    });

    // Click confirm in modal
    const confirmBtn = screen.getByRole('button', { name: 'contract.convert.btn_confirm' });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(postRequests.length).toBe(1);
    });

    const contractReq = postRequests[0];
    expect(contractReq.url).toContain('/api/v2/r/sales-contracts');
    expect(contractReq.headers.get('Idempotency-Key')).toBeTruthy();
    expect(contractReq.body.party_id).toBe('11111111-1111-4111-8111-111111111111');
    expect(contractReq.body.quotation_id).toBe('33333333-3333-4333-8333-333333333333');
  });
});
