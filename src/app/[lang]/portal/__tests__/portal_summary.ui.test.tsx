// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import PortalSummaryPage from '../page';

const EXPECTED_COMPANY = 'COMP-PORTAL-TEST';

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
  useLanguage: () => ({ t: (k: string) => k, language: 'ko' }),
}));

vi.mock('@/components/portal/PortalContext', () => ({
  usePortal: () => ({
    me: {
      name: '홍길동',
      email: 'client@example.com',
      client_name: '(주)한빛상사',
      company_id: EXPECTED_COMPANY,
      seller: { name: '(주)코빌상사' },
      settings: { show_ledger: true },
    },
    user: { uid: 'user-portal-1' },
    loading: false,
    error: null,
    refreshMe: vi.fn(),
    logout: vi.fn(),
  }),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/ko/portal',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Portal Summary Page UI (W4 U-U2 v2)', () => {
  const mockFetch = vi.fn<typeof fetch>();

  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('should load summary cards and recent shipments from /api/v2/portal/summary and /api/v2/portal/shipments', async () => {
    mockFetch.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');
      const method = init?.method?.toUpperCase() || 'GET';

      // 목은 경로·메서드·x-company-id 헤더가 맞을 때만 성공을 돌려준다
      if (companyId !== EXPECTED_COMPANY) {
        return jsonResponse({ error: 'INVALID_COMPANY' }, 400);
      }
      if (method !== 'GET') {
        return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405);
      }

      if (url.includes('/api/v2/portal/summary')) {
        return jsonResponse({
          in_progress_orders: 5,
          shipments_this_month: 12,
          receivable_balance: 1500000,
          as_of: '2026-11-10 12:00:00',
        });
      }

      if (url.includes('/api/v2/portal/shipments')) {
        return jsonResponse({
          rows: [
            {
              id: 'shp-100',
              document_no: 'SHP-2026-100',
              sales_order_id: null,
              carrier_id: null,
              tracking_no: '',
              shipped_at: '2026-11-10',
              delivered_at: null,
              status: 'DELIVERED',
            },
          ],
          total: 1,
        });
      }

      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    render(<PortalSummaryPage />);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/summary', expect.anything());
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/shipments', expect.anything());
      expect(screen.getByText('미결 주문')).toBeInTheDocument();
    });

    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('이번 달 출하')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('SHP-2026-100')).toBeInTheDocument();
  });

  it('should fetch delivery note from /api/v2/portal/shipments/[id]/delivery-note and open modal', async () => {
    mockFetch.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');
      const method = init?.method?.toUpperCase() || 'GET';

      if (companyId !== EXPECTED_COMPANY) {
        return jsonResponse({ error: 'INVALID_COMPANY' }, 400);
      }
      if (method !== 'GET') {
        return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405);
      }

      if (url.includes('/api/v2/portal/summary')) {
        return jsonResponse({ in_progress_orders: 1, shipments_this_month: 1, receivable_balance: 50000, as_of: '2026-11-10' });
      }

      if (url.endsWith('/api/v2/portal/shipments')) {
        return jsonResponse({
          rows: [
            {
              id: 'shp-200',
              document_no: 'SHP-200',
              sales_order_id: null,
              carrier_id: null,
              tracking_no: '',
              shipped_at: '2026-11-10',
              delivered_at: null,
              status: 'SHIPPED',
            },
          ],
          total: 1,
        });
      }

      if (url.includes('/api/v2/portal/shipments/shp-200/delivery-note')) {
        return jsonResponse({
          id: 'shp-200',
          shipment_no: 'SHP-200',
          shipped_at: '2026-11-10',
          seller: { company_name: '(주)코빌상사', biz_no: '123-45-67890' },
          client: { client_id: 'cl-1', client_name: '(주)한빛상사' },
          items: [{ item_name: '테스트부품', spec: 'A1', qty: 10, unit_price: 5000, amount: 50000 }],
          total_amount: 50000,
        });
      }

      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    render(<PortalSummaryPage />);

    await waitFor(() => {
      expect(screen.getByText('SHP-200')).toBeInTheDocument();
    });

    const noteButton = screen.getByRole('button', { name: '명세서' });
    fireEvent.click(noteButton);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/shipments/shp-200/delivery-note', expect.anything());
      expect(screen.getAllByText('거래명세서').length).toBeGreaterThan(0);
      expect(screen.getByText('테스트부품')).toBeInTheDocument();
    });
  });

  it('가짜 응답이 옛 모양({ shipments: [...] })이면 출고 목록 항목이 0개로 보인다', async () => {
    mockFetch.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');
      const method = init?.method?.toUpperCase() || 'GET';

      if (companyId !== EXPECTED_COMPANY) {
        return jsonResponse({ error: 'INVALID_COMPANY' }, 400);
      }
      if (method !== 'GET') {
        return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405);
      }

      if (url.includes('/api/v2/portal/summary')) {
        return jsonResponse({
          in_progress_orders: 0,
          shipments_this_month: 0,
          receivable_balance: 0,
          as_of: '2026-11-10 12:00:00',
        });
      }

      if (url.includes('/api/v2/portal/shipments')) {
        return jsonResponse({
          shipments: [
            {
              id: 'shp-legacy',
              shipment_no: 'SHP-LEGACY-001',
              status: 'DELIVERED',
              created_at: '2026-11-10',
            },
          ],
        });
      }

      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    render(<PortalSummaryPage />);

    await waitFor(() => {
      expect(screen.getByText('최근 출하 내역이 없습니다.')).toBeInTheDocument();
    });

    expect(screen.queryByText('SHP-LEGACY-001')).not.toBeInTheDocument();
  });
});
