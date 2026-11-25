// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import koLocale from '@/locales/ko.json';
import LicenseStatusBanner from '@/components/local/LicenseStatusBanner';

function lookupKo(key: string): string {
  const dict = koLocale as Record<string, unknown>;
  if (typeof dict[key] === 'string') return dict[key] as string;
  const nested = key.split('.').reduce<unknown>(
    (acc, part) => (acc && typeof acc === 'object' && part in (acc as Record<string, unknown>)
      ? (acc as Record<string, unknown>)[part]
      : undefined),
    dict
  );
  return typeof nested === 'string' ? nested : key;
}

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ me: { currentCompanyId: 'comp-1' }, loading: false }) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ lang: 'KO', routeLang: 'ko', t: lookupKo }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

describe('LicenseStatusBanner & LicenseActivationModal', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('renders D-N remaining days, expiry date, sales_channel and 30D/7D/1D alert tiers', async () => {
    const cases = [
      { days: 25, exp: '2026-12-20T00:00:00.000Z', ch: 'SMARTSTORE', tier: '30d' },
      { days: 5, exp: '2026-11-30T00:00:00.000Z', ch: 'COUPANG', tier: '7d' },
      { days: 1, exp: '2026-11-26T00:00:00.000Z', ch: 'DIRECT_MALL', tier: '1d' },
    ];
    for (const c of cases) {
      cleanup();
      fetchMock.mockResolvedValueOnce(jsonResponse({
        enabled: true, status: 'ACTIVE', remainingDays: c.days, expiresAt: c.exp, salesChannel: c.ch,
      }));
      await act(async () => { render(<LicenseStatusBanner />); });
      await waitFor(() => expect(screen.getByText(`D-${c.days}`)).toBeTruthy());
      expect(screen.getByText(new RegExp(c.exp.slice(0, 10)))).toBeTruthy();
      expect(screen.getByText(new RegExp(c.ch))).toBeTruthy();
      expect(screen.getByTestId('license-status-banner').getAttribute('data-alert-tier')).toBe(c.tier);
    }
  });

  it('shows READ_ONLY warning badge when license is expired', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({
      enabled: true, status: 'EXPIRED', remainingDays: 0, expiresAt: '2026-11-01T00:00:00.000Z',
      salesChannel: 'SMARTSTORE', readOnly: true,
    }));
    await act(async () => { render(<LicenseStatusBanner />); });
    await waitFor(() => expect(screen.getByText('READ_ONLY')).toBeTruthy());
    expect(screen.getByText('D-0')).toBeTruthy();
    expect(screen.getByTestId('license-status-banner').getAttribute('data-alert-tier')).toBe('expired');
  });

  it('opens LicenseActivationModal on button click, submits 3-year code, and triggers refresh callback', async () => {
    const onLicenseUpdated = vi.fn();
    let getCount = 0;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = (init?.method || 'GET').toUpperCase();
      if (url.includes('/api/v2/me/license') && method === 'GET') {
        getCount += 1;
        return jsonResponse(getCount === 1
          ? { enabled: true, status: 'ACTIVE', remainingDays: 10, expiresAt: '2026-12-05T00:00:00.000Z', salesChannel: 'SMARTSTORE' }
          : { enabled: true, status: 'ACTIVE', remainingDays: 1105, expiresAt: '2029-12-05T00:00:00.000Z', salesChannel: 'SMARTSTORE' });
      }
      if (url.includes('/api/v2/me/license') && method === 'POST') {
        return jsonResponse({ enabled: true, status: 'ACTIVE', remainingDays: 1105, expiresAt: '2029-12-05T00:00:00.000Z', salesChannel: 'SMARTSTORE' });
      }
      return jsonResponse({});
    });

    await act(async () => { render(<LicenseStatusBanner onLicenseUpdated={onLicenseUpdated} />); });
    const openBtn = await screen.findByRole('button', { name: /코드 등록\/연장/ });
    await act(async () => { fireEvent.click(openBtn); });

    const input = await screen.findByLabelText(/3년 라이선스 코드|라이선스 코드/);
    expect(screen.queryByRole('button', { name: /14일 무료 체험/ })).toBeNull();
    fireEvent.change(input, { target: { value: 'ABCD-EFGH-2345-6789' } });

    const submitBtn = screen.getByRole('button', { name: /코드 적용|등록하기/ });
    await act(async () => { fireEvent.click(submitBtn); });

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(
        ([u, i]) => String(u).includes('/api/v2/me/license') && (i?.method || 'GET').toUpperCase() === 'POST'
      );
      expect(postCall).toBeTruthy();
      expect(String(postCall?.[1]?.body)).toContain('ABCD-EFGH-2345-6789');
      expect(String(postCall?.[1]?.body)).toContain('"action":"ACTIVATE"');
      expect(onLicenseUpdated).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => expect(screen.getByText('D-1105')).toBeTruthy());
  });

  it('distributes pasted 16-char code with spaces/lowercase across 4 inputs in one Ctrl+V', async () => {
    fetchMock.mockImplementation(async (_input, init) => {
      const method = (init?.method || 'GET').toUpperCase();
      if (method === 'POST') return jsonResponse({ enabled: true, status: 'ACTIVE', remainingDays: 1095 });
      return jsonResponse({ enabled: true, status: 'ACTIVE', remainingDays: 10, expiresAt: '2026-12-05T00:00:00.000Z' });
    });
    await act(async () => { render(<LicenseStatusBanner />); });
    await act(async () => { fireEvent.click(await screen.findByRole('button', { name: /코드 등록\/연장/ })); });
    const firstBox = (await screen.findByLabelText(/3년 라이선스 코드|라이선스 코드/)) as HTMLInputElement;
    fireEvent.paste(firstBox, { clipboardData: { getData: () => '  k9p4-m7w2-h5r8-n3q6  ' } });
    expect(firstBox.value).toBe('K9P4');
    expect((screen.getByLabelText('Segment 2') as HTMLInputElement).value).toBe('M7W2');
    expect((screen.getByLabelText('Segment 3') as HTMLInputElement).value).toBe('H5R8');
    expect((screen.getByLabelText('Segment 4') as HTMLInputElement).value).toBe('N3Q6');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /코드 적용|등록하기/ })); });
    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(([, i]) => (i?.method || 'GET').toUpperCase() === 'POST');
      expect(String(postCall?.[1]?.body)).toContain('K9P4-M7W2-H5R8-N3Q6');
    });
  });

  it('hides cleanly when endpoint returns 404/unconfigured or enabled is false', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: 'Not found' }, 404));
    const { container } = render(<LicenseStatusBanner />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(container.querySelector('[data-testid="license-status-banner"]')).toBeNull();

    cleanup();
    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(jsonResponse({ enabled: false }));
    const res2 = render(<LicenseStatusBanner />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(res2.container.querySelector('[data-testid="license-status-banner"]')).toBeNull();
  });
});
