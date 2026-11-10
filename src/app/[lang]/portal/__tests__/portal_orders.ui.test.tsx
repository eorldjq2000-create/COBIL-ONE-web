import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import PortalOrdersPage from '../orders/page';
import PortalOrderDetailPage from '../orders/[id]/page';

interface CustomMatchers<R = unknown> { toBeInTheDocument(): R; }
declare module 'vitest' {
  interface Assertion<T = any> extends CustomMatchers<T> {}
  interface AsymmetricMatchersContaining extends CustomMatchers {}
}
expect.extend({
  toBeInTheDocument: (received: unknown) => {
    const el = received as Element | null | undefined;
    return {
      pass: Boolean(el && (el.ownerDocument?.contains(el) ?? true)),
      message: () => 'expected element to be in document',
    };
  },
});

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'ord-123' }),
  usePathname: () => '/ko/portal/orders',
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (str: string) => str,
  }),
}));

describe('Portal Orders UI (W4 U-U3 v2)', () => {
  const mockFetch = vi.fn<typeof fetch>();

  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('should fetch order list from /api/v2/portal/orders and order detail with item spec', async () => {
    mockFetch.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));

      if (method !== 'GET') {
        return new Response(JSON.stringify({ error: 'METHOD_NOT_ALLOWED' }), { status: 405 });
      }

      const companyHeader = headers.get('x-company-id');
      if (companyHeader && companyHeader !== 'COMP-TEST-PORTAL') {
        return new Response(JSON.stringify({ error: 'UNAUTHORIZED_COMPANY' }), { status: 403 });
      }

      if (url === '/api/v2/portal/orders') {
        return new Response(
          JSON.stringify({
            rows: [
              {
                id: 'ord-123',
                document_no: 'SO-2026-0001',
                order_date: '2026-11-10',
                total_amount_krw: 120000,
                status: 'APPROVED',
                lines: [
                  {
                    id: 'line-1',
                    line_no: 1,
                    item_id: 'item-1',
                    quantity: 2,
                    unit_price_krw: 60000,
                    supply_amount_krw: 120000,
                    tax_amount_krw: 12000,
                    total_amount_krw: 132000,
                  },
                ],
              },
            ],
            total: 1,
          }),
          {
            status: 200,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          }
        );
      }

      if (url === '/api/v2/portal/orders/ord-123') {
        return new Response(
          JSON.stringify({
            id: 'ord-123',
            document_no: 'SO-2026-0001',
            order_date: '2026-11-10',
            total_amount_krw: 120000,
            status: 'APPROVED',
            items: [
              {
                item_name: '고정밀 베어링',
                spec: '6204ZZ',
                qty: 2,
                unit_price: 60000,
                amount: 120000,
                shipped_qty: 2,
              },
            ],
            shipments: [
              {
                shipment_no: 'SHP-2026-001',
                status: 'DELIVERED',
                created_at: '2026-11-10',
              },
            ],
          }),
          {
            status: 200,
            headers: { 'content-type': 'application/json; charset=utf-8' },
          }
        );
      }

      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 });
    });

    // 1. Render PortalOrdersPage
    const { unmount } = render(<PortalOrdersPage />);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/orders', expect.anything());
    });

    expect(screen.getByText('SO-2026-0001')).toBeInTheDocument();
    unmount();

    // 2. Render PortalOrderDetailPage
    render(<PortalOrderDetailPage />);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/orders/ord-123', expect.anything());
    });

    expect(screen.getByText('고정밀 베어링')).toBeInTheDocument();
    expect(screen.getByText('6204ZZ')).toBeInTheDocument();
  });
});
