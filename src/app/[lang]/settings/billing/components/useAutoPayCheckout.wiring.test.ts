import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { useEffect } from 'react';
import { useAutoPayCheckout } from './useAutoPayCheckout';
import { BILLING_CONSENT_VERSION } from '@/lib/legal/policyVersions';

let mockIsAutoPayReady = true;
vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => ({ isAutoPayReady: mockIsAutoPayReady }),
}));

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (cb: any) => cb(),
}));

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}));

function TestHarness({ options }: { options: any }) {
  useAutoPayCheckout(options);
  return null;
}

describe('useAutoPayCheckout wiring', () => {
  let mockSessionStorage: Record<string, string> = {};
  let originalWindow: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSessionStorage = {};
    mockIsAutoPayReady = true;

    global.sessionStorage = {
      getItem: vi.fn((key: string) => mockSessionStorage[key] || null),
      setItem: vi.fn((key: string, val: string) => { mockSessionStorage[key] = val; }),
      removeItem: vi.fn((key: string) => { delete mockSessionStorage[key]; }),
      clear: vi.fn(() => { mockSessionStorage = {}; }),
      length: 0,
      key: vi.fn(() => null),
    };

    originalWindow = global.window;
  });

  afterEach(() => {
    global.window = originalWindow;
    vi.restoreAllMocks();
  });

  it('마운트 시 쿼리 billingKey + sessionStorage pending -> activate 1회 + 쿼리 제거', async () => {
    mockSessionStorage['cobil_autopay_pending'] = JSON.stringify({
      paymentId: 'pay_wiring_100',
      version: BILLING_CONSENT_VERSION,
    });

    const replaceStateMock = vi.fn();
    (global as any).window = {
      location: {
        search: '?billingKey=bkey_wiring_val',
        href: 'http://localhost/test?billingKey=bkey_wiring_val',
      },
      history: {
        replaceState: replaceStateMock,
      },
    };

    const apiFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, auto_pay_registered: true }),
    });

    TestHarness({ options: { apiFetch } });

    await vi.waitFor(() => {
      expect(apiFetch).toHaveBeenCalledTimes(1);
    });

    expect(apiFetch).toHaveBeenCalledWith('/api/portone/billing-key/activate', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        paymentId: 'pay_wiring_100',
        billingKey: 'bkey_wiring_val',
        consent: { version: BILLING_CONSENT_VERSION },
      }),
    }));

    expect(replaceStateMock).toHaveBeenCalled();
    const replacedUrl = replaceStateMock.mock.calls[0][2];
    expect(replacedUrl).not.toContain('billingKey=');
  });

  it('쿼리 없음 -> activate 0', async () => {
    mockSessionStorage['cobil_autopay_pending'] = JSON.stringify({
      paymentId: 'pay_wiring_200',
      version: BILLING_CONSENT_VERSION,
    });

    (global as any).window = {
      location: {
        search: '',
        href: 'http://localhost/test',
      },
      history: {
        replaceState: vi.fn(),
      },
    };

    const apiFetch = vi.fn();
    TestHarness({ options: { apiFetch } });

    await new Promise((r) => setTimeout(r, 50));
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('플래그 꺼짐 + 쿼리 billingKey -> activate 0', async () => {
    mockIsAutoPayReady = false;

    mockSessionStorage['cobil_autopay_pending'] = JSON.stringify({
      paymentId: 'pay_wiring_300',
      version: BILLING_CONSENT_VERSION,
    });

    (global as any).window = {
      location: {
        search: '?billingKey=bkey_wiring_val',
        href: 'http://localhost/test?billingKey=bkey_wiring_val',
      },
      history: {
        replaceState: vi.fn(),
      },
    };

    const apiFetch = vi.fn();
    TestHarness({ options: { apiFetch } });

    await new Promise((r) => setTimeout(r, 50));
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
