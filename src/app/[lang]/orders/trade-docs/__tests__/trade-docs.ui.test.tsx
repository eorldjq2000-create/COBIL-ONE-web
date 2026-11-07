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
});
