// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import LicenseStatusBanner from '@/components/local/LicenseStatusBanner';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ me: { currentCompanyId: 'comp-1' }, loading: false }) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ lang: 'KO', routeLang: 'ko', t: (k: string) => k }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

describe('C-LIC2 license banner reads the me/license contract', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let auth: ReturnType<typeof fakeAuth>;
  let restoreAuth: () => void;

  beforeEach(() => {
    auth = fakeAuth();
    restoreAuth = setAuthProviderForTest(auth.provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
  });
  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('shows daysRemaining and licenseExpiresAt from GET /api/v2/me/license', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({
      active: true, valid: true, source: 'ONLINE', daysRemaining: 40, dDayLabel: 'D-40',
      licenseExpiresAt: '2027-01-05T00:00:00.000Z', readOnly: false, alertStage: 'NONE',
    }));
    await act(async () => { render(<LicenseStatusBanner />); });
    await waitFor(() => expect(screen.getByText('D-40')).toBeTruthy());
    expect(screen.getByText(/2027-01-05/)).toBeTruthy();
    expect(screen.getByTestId('license-status-banner').getAttribute('data-alert-tier')).toBe('ok');
  });

  it('signs out when another PC took the license session (409 SESSION_SUPERSEDED)', async () => {
    fetchMock.mockImplementation(async (input) => (String(input).includes('/api/v2/me/license')
      ? jsonResponse({ error: { code: 'SESSION_SUPERSEDED', message: 'x' } }, 409)
      : new Response(null, { status: 204 })));
    await act(async () => { render(<LicenseStatusBanner />); });
    await waitFor(() => expect(auth.methods.signOut).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('license-status-banner')).toBeNull();
  });
});
