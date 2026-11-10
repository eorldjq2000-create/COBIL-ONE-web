// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import TradeDocDetailPage from '../[id]/page';

const mockPush = vi.fn();
vi.mock('@/hooks/useLocalizedRouter', () => ({
  useLocalizedRouter: () => ({ push: mockPush, replace: vi.fn() }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', role: 'admin', company_code: 'COMP' }, currentViewBranchId: null }),
}));

vi.mock('@/components/SubscriptionGuard', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

describe('TradeDocDetail UI (v2)', () => {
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

  it('renders detail with listColumns keys, displays pending for field review, and handles DELETE with Idempotency-Key', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method?.toUpperCase() ?? 'GET';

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

      if (url.includes('/api/v2/r/trade-documents/doc-123') && method === 'GET') {
        return jsonResponse({
          id: '11111111-1111-4111-8111-111111111111',
          row_version: 1,
          document_no: 'TD-2026-999',
          trade_type: 'IMPORT',
          document_type: 'BL',
          file_object_id: 'file-001',
          status: 'EXTRACTED',
          created_at: '2026-11-01T00:00:00Z',
          fabricated_phantom_col: 'PHANTOM_DOC_DETAIL_VALUE',
        });
      }

      if (url.includes('/api/v2/r/trade-documents/doc-123/cancel') && method === 'POST') {
        return jsonResponse({ ok: true });
      }

      return jsonResponse({});
    });

    const paramsPromise = Promise.resolve({ id: 'doc-123' });
    render(<TradeDocDetailPage params={paramsPromise} />);

    await waitFor(() => {
      expect(screen.getAllByText('TD-2026-999').length).toBeGreaterThanOrEqual(1);
    });

    expect(screen.getByText('IMPORT')).toBeDefined();
    expect(screen.getByText('BL')).toBeDefined();
    expect(screen.getByText('EXTRACTED')).toBeDefined();
    expect(screen.getByText('file-001')).toBeDefined();
    expect(screen.getByText('필드 심사는 준비 중입니다.')).toBeDefined();

    // 지어낸 필드 방지 단언
    expect(screen.queryByText('PHANTOM_DOC_DETAIL_VALUE')).toBeNull();

    // 삭제 버튼 클릭 시 DELETE 호출 및 Idempotency-Key 단언
    const deleteBtn = screen.getByRole('button', { name: '삭제' });
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      const cancelCall = fetchMock.mock.calls.find((call) => {
        const u = String(call[0]);
        const m = call[1]?.method?.toUpperCase();
        return u.includes('/api/v2/r/trade-documents/doc-123/cancel') && m === 'POST';
      });
      expect(cancelCall).toBeDefined();
      const headers = new Headers(cancelCall![1]?.headers);
      expect(headers.get('Idempotency-Key')).toBeTruthy();
      expect(mockPush).toHaveBeenCalledWith('/orders/trade-docs');
    });
  });
});
