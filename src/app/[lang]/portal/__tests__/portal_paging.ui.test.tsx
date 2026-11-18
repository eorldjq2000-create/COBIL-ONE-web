import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import PortalShipmentsPage from '../shipments/page';
import PortalInvoicesPage from '../invoices/page';
import PortalOrdersPage from '../orders/page';

interface CustomMatchers<R = unknown> { toBeInTheDocument(): R; toBeDisabled(): R; }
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
  toBeDisabled: (received: unknown) => {
    const el = received as HTMLButtonElement | Element | null | undefined;
    const pass = Boolean((el as HTMLButtonElement)?.disabled || el?.hasAttribute('disabled') || el?.getAttribute('aria-disabled') === 'true');
    return {
      pass,
      message: () => (pass ? 'expected element not to be disabled' : 'expected element to be disabled'),
    };
  },
});

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (str: string) => str, formatCurrency: (val: number) => `${val.toLocaleString()} 원` }),
}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/ko/portal',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => React.createElement('div', { 'data-portal': 'true' }, children),
}));
vi.mock('@/lib/v2/auth', () => ({
  getAccessToken: vi.fn().mockResolvedValue('test-portal-token'),
  changePassword: vi.fn(),
}));

describe('Portal paging and v2 token tests', () => {
  let mockFetch: any;
  let currentTotal = 1;
  const allCalls: [RequestInfo | URL, RequestInit | undefined][] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch = vi.fn().mockImplementation((input: RequestInfo | URL, init?: RequestInit) => {
      allCalls.push([input, init]);
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method || 'GET').toUpperCase();

      if (url.startsWith('/api/v2/portal/shipments') && method === 'GET') {
        return Promise.resolve({
          ok: true, status: 200,
          json: async () => ({
            rows: [{ id: 'shp-1', document_no: 'SHP-001', carrier_id: 'cj', sales_order_id: 'SO-1', tracking_no: '123', shipped_at: '2026-11-10', status: 'SHIPPED' }],
            total: currentTotal,
          }),
        });
      }
      if (url.startsWith('/api/v2/portal/invoices') && method === 'GET') {
        return Promise.resolve({
          ok: true, status: 200,
          json: async () => ({
            rows: [{ id: 'inv-1', document_no: 'INV-001', issue_date: '2026-11-10', supply_amount_krw: 100000, tax_amount_krw: 10000, status: 'ISSUED', approval_no: 'APP-001' }],
            total: currentTotal,
          }),
        });
      }
      if (url.startsWith('/api/v2/portal/orders') && method === 'GET') {
        return Promise.resolve({
          ok: true, status: 200,
          json: async () => ({
            rows: [{ id: 'ord-1', order_number: 'ORD-001', created_at: '2026-11-10', total_amount: 50000, stage: 'RECEIVED', item_count: 1 }],
            total: currentTotal,
          }),
        });
      }
      return Promise.resolve({ ok: false, status: 404, json: async () => ({ error: 'NOT_FOUND' }) });
    });
    global.fetch = mockFetch;
  });

  afterEach(() => { cleanup(); });

  it('P1: 출하 total 45 페이징 동작', async () => {
    currentTotal = 45;
    render(<PortalShipmentsPage />);
    await waitFor(() => { expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/shipments', expect.anything()); });
    const nextBtn = screen.getByText('다음');
    expect(nextBtn).not.toBeDisabled();
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/shipments?limit=20&offset=20', expect.anything());
      expect(screen.getByText('페이지 2')).toBeInTheDocument();
    });

    const prevBtn = screen.getByText('이전');
    expect(prevBtn).not.toBeDisabled();
    fireEvent.click(prevBtn);
    await waitFor(() => {
      const lastCall = mockFetch.mock.calls[mockFetch.mock.calls.length - 1];
      expect(lastCall[0]).toBe('/api/v2/portal/shipments');
    });
  });

  it('P2: 출하 total 1 페이징 버튼 비활성화', async () => {
    currentTotal = 1;
    render(<PortalShipmentsPage />);
    await waitFor(() => { expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/shipments', expect.anything()); });
    expect(screen.getByText('다음')).toBeDisabled();
    expect(screen.getByText('이전')).toBeDisabled();
  });

  it('P3: 청구서 total 21 페이징 동작', async () => {
    currentTotal = 21;
    render(<PortalInvoicesPage />);
    await waitFor(() => { expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/invoices', expect.anything()); });
    const nextBtn = screen.getByText('다음');
    expect(nextBtn).not.toBeDisabled();
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/invoices?limit=20&offset=20', expect.anything());
      expect(screen.getByText('페이지 2')).toBeInTheDocument();
    });
    expect(nextBtn).toBeDisabled();
  });

  it('P4: 주문 total 41 페이징 동작', async () => {
    currentTotal = 41;
    render(<PortalOrdersPage />);
    await waitFor(() => { expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/orders', expect.anything()); });
    const nextBtn = screen.getByText('다음');
    expect(nextBtn).not.toBeDisabled();
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/portal/orders?limit=20&offset=20', expect.anything());
      expect(screen.getByText('페이지 2')).toBeInTheDocument();
    });
    expect(nextBtn).not.toBeDisabled();
    fireEvent.click(nextBtn);

    await waitFor(() => {
      const lastCall = mockFetch.mock.calls[mockFetch.mock.calls.length - 1];
      expect(lastCall[0]).toBe('/api/v2/portal/orders?limit=20&offset=40');
      expect(screen.getByText('페이지 3')).toBeInTheDocument();
    });
    expect(nextBtn).toBeDisabled();
  });

  it('P5: fetch 에 넘어간 모든 URL 에 cursor= 가 없다', () => {
    expect(allCalls.length).toBeGreaterThan(0);
    expect(allCalls.every(([u]) => !String(u).includes('cursor='))).toBe(true);
  });

  it('P6: 출하 화면 fetch 호출 헤더에 Authorization: Bearer test-portal-token 포함', async () => {
    currentTotal = 1;
    render(<PortalShipmentsPage />);
    await waitFor(() => { expect(mockFetch).toHaveBeenCalled(); });
    const firstCallInit = mockFetch.mock.calls[0][1];
    const headers = firstCallInit?.headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer test-portal-token');
  });
});
