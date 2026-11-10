// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent, renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';
import EdiInbox from '../EdiInbox';
import { useEdiDocuments } from '@/hooks/scm/useEdiDocuments';

const TEST_COMPANY_ID = 'company-test-123';

expect.extend({
  toBeInTheDocument(received: unknown) {
    return {
      pass: received instanceof HTMLElement && document.contains(received),
      message: () => '기대 요소가 현재 문서에 있어야 합니다.',
    };
  },
});
declare module 'vitest' {
  interface Assertion<T = any> {
    toBeInTheDocument(): T;
  }
}

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ lang: 'ko' }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (k: string) => k,
    formatCurrency: (v: number) => `${v.toLocaleString()}원`,
    lang: 'ko',
  }),
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: {
      uid: 'user-test-1',
      user_name: '테스터',
      company_code: TEST_COMPANY_ID,
      branch: '본사',
      role: 'admin',
    },
    currentViewBranchId: null,
    loading: false,
  }),
}));

vi.mock('@/hooks/scm/useEdiPartners', () => ({
  useEdiPartners: () => ({
    partners: [{ partner_id: 'partner-uuid-1', client_name: '테스트거래처', sender_id: 'TEST_SENDER' }],
    isLoading: false,
    reload: vi.fn(),
  }),
}));

vi.mock('@/hooks/scm/useEdiOutbound', () => ({
  useEdiOutbound: () => ({
    documents: [],
    currentDoc: null,
    failedBadge: 0,
    isLoading: false,
    isActionLoading: false,
    loadFailedCount: vi.fn(),
    loadDocuments: vi.fn(),
    loadDocument: vi.fn(),
    send: vi.fn(),
    portalExport: vi.fn(),
    portalDone: vi.fn(),
    downloadRaw: vi.fn(),
    deleteRaw: vi.fn(),
    setCurrentDoc: vi.fn(),
  }),
}));

describe('EdiInbox UI & useEdiDocuments v2 Integration', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const companyId = headers.get('x-company-id');

      if (companyId !== TEST_COMPANY_ID) {
        return new Response(JSON.stringify({ error: 'UNAUTHORIZED_COMPANY' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.includes('/api/v2/r/edi-documents') && !url.includes('/confirm') && method === 'GET') {
        const isDetail = url.includes('/doc-uuid-1');
        const docPayload = {
          id: 'doc-uuid-1',
          edi_partner_id: 'partner-uuid-1',
          direction: 'IN',
          message_type: '850',
          partner_message_id: 'PO-20261110-001',
          schema_version: 'v1',
          status: 'DRAFTED',
          row_version: 1,
          created_at: '2026-11-10T12:00:00+09:00',
          parsed: {
            po_date: '2026-11-10',
            delivery_date: '2026-11-15',
            ship_to: { name: '서울물류센터', code: 'LOC-01' },
            lines: [
              { line_no: 1, partner_sku: 'SKU-01', qty: 10, uom: 'EA', unit_price: 1000, item_id: 'item-uuid-1', match: 'OK', sku_code: 'ITEM-01' }
            ]
          }
        };

        if (isDetail) {
          return new Response(JSON.stringify(docPayload), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }

        return new Response(JSON.stringify({
          rows: [docPayload],
          offset: 0,
          limit: 50
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      if (url.includes('/api/v2/edi/documents/doc-uuid-1/confirm') && method === 'POST') {
        return new Response(JSON.stringify({
          ok: true,
          status: 'CONFIRMED',
          sales_order_id: 'so-uuid-999',
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }

      return new Response(JSON.stringify({ error: 'NOT_FOUND' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    });
  });

  afterEach(() => {
    cleanup();
    if (restoreAuth) restoreAuth();
    vi.unstubAllGlobals();
  });

  it('should load documents via /api/v2/r/edi-documents and confirm draft via /api/v2/edi/documents/[id]/confirm', async () => {
    const { result } = renderHook(() => useEdiDocuments());

    await act(async () => {
      await result.current.loadDocuments({ direction: 'IN' });
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/v2/r/edi-documents'),
      expect.anything()
    );

    render(<EdiInbox />);

    await waitFor(() => {
      expect(screen.getAllByText('PO-20261110-001')[0]).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByText('PO-20261110-001')[0]);

    await waitFor(() => {
      expect(screen.getByText('수주 확정')).toBeInTheDocument();
    });

    let confirmRes: any;
    await act(async () => {
      confirmRes = await result.current.confirm('doc-uuid-1');
    });

    expect(confirmRes.status).toBe(200);

    fireEvent.click(screen.getByText('수주 확정'));

    await waitFor(() => {
      expect(screen.getByText('CONFIRMED')).toBeInTheDocument();
    });
  });
});
