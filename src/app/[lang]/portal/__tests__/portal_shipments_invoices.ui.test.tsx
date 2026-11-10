import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import PortalShipmentsPage from '../shipments/page';
import PortalInvoicesPage from '../invoices/page';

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

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (str: string) => str,
    formatCurrency: (val: number) => `${val.toLocaleString()} 원`,
  }),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/ko/portal',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { 'data-portal': 'true' }, children),
}));

vi.mock('@/lib/firebase', () => ({
  auth: {
    currentUser: {
      getIdToken: vi.fn().mockResolvedValue('test-portal-token'),
    },
  },
}));

describe('Portal shipments and invoices v2 route migration tests', () => {
  let mockFetch: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch = vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();

      if (url.startsWith('/api/v2/portal/shipments') && method === 'GET') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            rows: [
              {
                id: 'shp-1',
                document_no: 'SHP-202611-0001',
                carrier_id: 'cjlogistics',
                sales_order_id: 'SO-101',
                tracking_no: '1234567890',
                shipped_at: '2026-11-10',
                delivered_at: null,
                status: 'SHIPPED',
              },
            ],
            total: 1,
          }),
        });
      }

      if (url.startsWith('/api/v2/portal/invoices') && method === 'GET') {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            rows: [
              {
                id: 'inv-1',
                document_no: 'INV-202611-0001',
                supplier_party_id: 'pt-sup',
                customer_party_id: 'pt-cust',
                issue_date: '2026-11-10',
                supply_amount_krw: 100000,
                tax_amount_krw: 10000,
                status: 'ISSUED',
                approval_no: '20261110-41000000-00000001',
              },
            ],
            total: 1,
          }),
        });
      }

      // 다른 경로나 맞지 않는 메서드는 404/405 반환
      return Promise.resolve({
        ok: false,
        status: 404,
        json: async () => ({ error: 'NOT_FOUND' }),
      });
    });

    global.fetch = mockFetch;
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('should load shipments and invoices from /api/v2/portal/shipments and /api/v2/portal/invoices', async () => {
    // 1. shipments 페이지 렌더링 및 v2 엔드포인트 호출 검증
    render(<PortalShipmentsPage />);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/shipments', expect.anything());
    });

    cleanup();

    // 2. invoices 페이지 렌더링 및 v2 엔드포인트 호출 및 발행완료 렌더링 검증
    render(<PortalInvoicesPage />);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/invoices', expect.anything());
    });

    await waitFor(() => {
      expect(screen.getByText('발행완료')).toBeInTheDocument();
    });
  });
});
