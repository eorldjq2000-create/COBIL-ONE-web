// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import EstimatesNewContent from '../new/components/EstimatesNewContent';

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
vi.mock('@/hooks/useLocalizedRouter', () => ({
  useLocalizedRouter: () => ({ push: mockPush }),
}));

describe('Estimates New UI (v2)', () => {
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

  it('submits a new quotation and its lines with Idempotency-Key via v2', async () => {
    const postRequests: Array<{ url: string; headers: Headers; body: any }> = [];

    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = init?.method || 'GET';

      if (method === 'POST') {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        const headers = new Headers(init?.headers);
        postRequests.push({ url, headers, body });

        if (url.includes('/api/v2/r/sales-quotations') && !url.includes('lines')) {
          return jsonResponse({
            id: '33333333-3333-4333-8333-333333333333',
            document_no: 'EST-2026-999',
            party_id: body.party_id,
            quotation_date: body.quotation_date,
            status: 'DRAFT',
          });
        }
        if (url.includes('/api/v2/r/sales-quotation-lines')) {
          return jsonResponse({
            id: '44444444-4444-4444-8444-444444444444',
            quotation_id: body.quotation_id,
            line_no: body.line_no,
            item_id: body.item_id,
            quantity: body.quantity,
            unit_price: body.unit_price,
          });
        }
      }

      if (url.includes('/api/v2/r/parties')) {
        return jsonResponse({
          rows: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              party_code: 'PT-001',
              legal_name: '테스트상사',
              trade_name: '테스트',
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
              sku: 'SKU-001',
              name: '베어링 부품',
              fabricated_extra: 'NOT_USED',
            },
          ],
        });
      }
      return jsonResponse({ rows: [] });
    });

    render(<EstimatesNewContent />);

    await waitFor(() => {
      expect(screen.getByText('테스트상사')).toBeDefined();
      expect(screen.getByText(/베어링 부품/)).toBeDefined();
    });

    // Fabricated column check:
    expect(screen.queryByText('NOT_USED')).toBeNull();

    const selects = screen.getAllByRole('combobox');
    // Select client
    fireEvent.change(selects[0], {
      target: { value: '11111111-1111-4111-8111-111111111111' },
    });

    // Select item
    fireEvent.change(selects[1], {
      target: { value: '22222222-2222-4222-8222-222222222222' },
    });

    // Enter qty & price
    const textboxes = screen.getAllByRole('textbox');
    fireEvent.change(textboxes[0], { target: { value: '5' } });
    fireEvent.change(textboxes[1], { target: { value: '25000' } });

    // Submit form
    const submitBtn = screen.getByRole('button', { name: '견적서 저장 및 등록' });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(postRequests.length).toBe(2);
    });

    // Header assertion:
    const headerReq = postRequests.find((r) => r.url.includes('/api/v2/r/sales-quotations') && !r.url.includes('lines'));
    expect(headerReq).toBeDefined();
    expect(headerReq?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(headerReq?.body.party_id).toBe('11111111-1111-4111-8111-111111111111');

    // Line assertion:
    const lineReq = postRequests.find((r) => r.url.includes('/api/v2/r/sales-quotation-lines'));
    expect(lineReq).toBeDefined();
    expect(lineReq?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(lineReq?.body.item_id).toBe('22222222-2222-4222-8222-222222222222');
    expect(lineReq?.body.quantity).toBe('5');
    expect(lineReq?.body.unit_price).toBe('25000');
  });
});
