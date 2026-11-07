// @vitest-environment jsdom
import React from 'react';
import { render, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import * as realtimeModule from '@/lib/v2/realtime';
import TradeDocsPage from '../page';
import TradeLcPage from '../lc/page';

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

describe('Trade Realtime Subscriptions (v2)', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  let subscribeSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    subscribeSpy = vi.spyOn(realtimeModule, 'subscribeCompanyChanges').mockImplementation(() => () => {});
  });

  afterEach(() => {
    cleanup();
    subscribeSpy.mockRestore();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('subscribes to realtime company changes when companyId is present for trade docs and lc', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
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
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      if (url.includes('/api/v2/r/letter-of-credits')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    render(<TradeDocsPage />);

    await waitFor(() => {
      expect(subscribeSpy).toHaveBeenCalledWith(
        '11111111-1111-4111-8111-111111111111',
        expect.any(Function),
        expect.any(Function)
      );
    });

    cleanup();
    subscribeSpy.mockClear();

    render(<TradeLcPage />);

    await waitFor(() => {
      expect(subscribeSpy).toHaveBeenCalledWith(
        '11111111-1111-4111-8111-111111111111',
        expect.any(Function),
        expect.any(Function)
      );
    });
  });
});
