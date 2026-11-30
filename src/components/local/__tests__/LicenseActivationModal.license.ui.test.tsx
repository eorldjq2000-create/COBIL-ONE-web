// @vitest-environment jsdom
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import LicenseActivationModal from '@/components/local/LicenseActivationModal';

const licenseLogin = vi.hoisted(() => vi.fn<(consents: Array<{ type: string; version: string }>) => Promise<boolean>>());
vi.mock('@/lib/v2/localAuthClient', () => ({ requestLocalLicenseLogin: licenseLogin }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ lang: 'KO', routeLang: 'ko', t: (k: string) => k }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

describe('C-LIC3 activation modal fetches a license ticket after a code is registered', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    vi.stubGlobal('fetch', fetchMock.mockReset());
    licenseLogin.mockReset();
  });
  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  async function submitCode(onSuccess: () => Promise<void>) {
    await act(async () => { render(<LicenseActivationModal isOpen onClose={() => undefined} onSuccess={onSuccess} />); });
    fireEvent.change(screen.getByLabelText('local.modal.codeLabel'), { target: { value: 'ABCD-EFGH-2345-6789' } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'local.modal.submitCodeBtn' })); });
  }

  it('asks local-auth for a license ticket after ACTIVATE succeeds and before onSuccess', async () => {
    const order: string[] = [];
    licenseLogin.mockImplementation(async () => { order.push('ticket'); return true; });
    const onSuccess = vi.fn(async () => { order.push('success'); });
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }));
    await submitCode(onSuccess);
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    const reqInit = fetchMock.mock.calls[0]?.[1] as { headers?: Record<string, string> } | undefined;
    expect(typeof reqInit?.headers?.['Idempotency-Key']).toBe('string');
    expect(reqInit?.headers?.['Idempotency-Key']?.length).toBeGreaterThan(0);
    expect(licenseLogin).toHaveBeenCalledTimes(1);
    expect(licenseLogin).toHaveBeenCalledWith([]);
    expect(order).toEqual(['ticket', 'success']);
  });

  it('does not ask for a ticket when ACTIVATE fails', async () => {
    const onSuccess = vi.fn(async () => undefined);
    fetchMock.mockResolvedValueOnce(jsonResponse({ error: { code: 'INVALID_CODE', message: 'x' } }, 400));
    await submitCode(onSuccess);
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(licenseLogin).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
