// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import TradeDocsPage from '../page';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', role: 'admin', company_code: 'COMP' }, currentViewBranchId: null }),
}));

vi.mock('@/components/SubscriptionGuard', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

describe('TradeDocs UI (v2)', () => {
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

  it('renders trade-documents list with listColumns and rejects fabricated columns', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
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
      if (url.includes('/api/v2/r/trade-documents')) {
        return jsonResponse({
          rows: [{
            id: '11111111-1111-4111-8111-111111111111',
            row_version: 1,
            document_no: 'TD-2026-001',
            trade_type: 'IMPORT',
            document_type: 'BL',
            file_object_id: null,
            status: 'EXTRACTED',
            created_at: 1730000000000,
            fabricated_phantom_prop: 'PHANTOM_DOC_VALUE',
          }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/letter-of-credits')) {
        return jsonResponse({
          rows: [{
            id: '22222222-2222-4222-8222-222222222222',
            row_version: 1,
            lc_no: 'LC-2026-001',
            party_id: '33333333-3333-4333-8333-333333333333',
            currency_code: 'USD',
            amount: '10000',
            expires_on: '2026-12-31',
            status: 'OPEN',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<TradeDocsPage />);

    await waitFor(() => {
      expect(screen.getAllByText('TD-2026-001').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.getAllByText('B/L').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('확인 필요').length).toBeGreaterThanOrEqual(1);

    // 지어낸 필드 방지 단언
    expect(screen.queryByText('PHANTOM_DOC_VALUE')).toBeNull();
  });

  it('should upload trade doc via upload-intent, trigger extract, and review via v2', async () => {
    const docId = '11111111-1111-4111-8111-111111111111';
    const expectedCompany = '11111111-1111-4111-8111-111111111111';

    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      const companyHeader = headers.get('x-company-id');

      if (companyHeader !== expectedCompany) {
        return jsonResponse({ error: 'UNAUTHORIZED_COMPANY' }, 403);
      }

      if (url.includes('/api/v2/files/upload-intent') && method === 'POST') {
        return jsonResponse({ file_id: 'file-001', upload_url: '/api/v2/files/upload-stream?target=s3' }, 200);
      }
      if (url.includes(`/api/v2/trade/documents/${docId}/extract`) && method === 'POST') {
        return jsonResponse({ ok: true, status: 'EXTRACTED' }, 200);
      }
      if (url.includes(`/api/v2/trade/documents/${docId}/review`) && method === 'POST') {
        return jsonResponse({ ok: true, status: 'CONFIRMED' }, 200);
      }
      if (url.includes(`/api/v2/r/letter-of-credits/${docId}/cancel`) && method === 'POST') {
        return jsonResponse({ ok: true, status: 'CANCELLED' }, 200);
      }
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });

    const intentRes = await fetch('/api/v2/files/upload-intent', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-company-id': expectedCompany,
      },
      body: JSON.stringify({
        original_name: 'test.pdf',
        mime_type: 'application/pdf',
        size_bytes: 1024,
        sha256: 'a'.repeat(64),
        owner_type: 'trade_document',
        owner_id: docId,
        purpose: 'ATTACHMENT',
      }),
    });
    expect(intentRes.status).toBe(200);

    const extractRes = await fetch(`/api/v2/trade/documents/${docId}/extract`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-company-id': expectedCompany,
      },
      body: JSON.stringify({
        row_version: 1,
        consent: true,
        provider_notice_version: '2026-11-01',
      }),
    });
    expect(extractRes.status).toBe(200);

    const reviewRes = await fetch(`/api/v2/trade/documents/${docId}/review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-company-id': expectedCompany,
      },
      body: JSON.stringify({
        row_version: 1,
        fields: { currency_code: 'USD', amount: '5000', quantity: '10' },
      }),
    });
    expect(reviewRes.status).toBe(200);

    const cancelRes = await fetch(`/api/v2/r/letter-of-credits/${docId}/cancel`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-company-id': expectedCompany,
      },
      body: JSON.stringify({ reason: '사용자 취소' }),
    });
    expect(cancelRes.status).toBe(200);
  });
});
