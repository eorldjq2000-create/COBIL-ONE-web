import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, renderHook, waitFor } from '@testing-library/react';
import { BillingOverview } from '../components/BillingOverview';
import { useBillingPricing } from '../components/useBillingPricing';
import { PaymentConfirmationDoc } from '@/components/billing/PaymentConfirmationDoc';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { v2Fetch } from '@/lib/v2/client';
import { kstDateStringAfterDays } from '@/lib/kst';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (str: string) => str,
    formatCurrency: (val: number) => `${val.toLocaleString()} 원`,
  }),
}));

vi.mock('@/lib/v2/client', () => ({
  v2Fetch: vi.fn(),
}));

describe('PGR55 Billing Honest UI Tests', () => {
  let restoreAuth: (() => void) | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    restoreAuth = setAuthProviderForTest({
      getSession: async () => ({
        data: { session: { access_token: 'mock-valid-token' } as any },
        error: null,
      }),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
    if (restoreAuth) restoreAuth();
  });

  it('U1 토큰 없음: ai_token_balance undefined 면 10,000 표시 안 되고 — 표시', () => {
    render(
      <BillingOverview
        appUser={{ uid: 'u1' }}
        formatCurrency={(val) => `${val.toLocaleString()} 원`}
        t={(str) => str}
        selectedModuleCount={0}
        serviceCredits={0}
        trialDaysLeft={0}
      />
    );

    expect(screen.queryByText(/10,000/)).toBeNull();
    expect(screen.getByText('—')).toBeDefined();
  });

  it('U2 토큰 있음: ai_token_balance 2500 이면 2,500 Tokens 표시', () => {
    render(
      <BillingOverview
        appUser={{ uid: 'u2', ai_token_balance: 2500 }}
        formatCurrency={(val) => `${val.toLocaleString()} 원`}
        t={(str) => str}
        selectedModuleCount={0}
        serviceCredits={0}
        trialDaysLeft={0}
      />
    );

    expect(screen.getByText('2,500 Tokens')).toBeDefined();
  });

  it('U3 확인서 금액: amount_krw 110,000 이 최종 결제 금액에 반영됨', () => {
    render(
      <PaymentConfirmationDoc
        payment={{
          id: 'p1',
          amount_krw: 110000,
          paid_at: '2026-11-01T00:00:00Z',
          status: 'PAID',
        }}
        onClose={vi.fn()}
        formatCurrency={(val) => `${val.toLocaleString()} 원`}
        t={(str) => str}
      />
    );

    expect(screen.getByText('최종 결제 금액')).toBeDefined();
    expect(screen.getByText('110,000 원')).toBeDefined();
  });

  it('U4 종료일 키: serverRights.subscription.endsOn 을 읽어 trialDaysLeft 산출', async () => {
    const endsOn = kstDateStringAfterDays(5);
    vi.mocked(v2Fetch).mockResolvedValueOnce({
      subscription: { endsOn },
    });

    const { result } = renderHook(() => useBillingPricing({}, false));

    await waitFor(() => {
      expect([5, 6]).toContain(result.current.trialDaysLeft);
    });
  });
});
