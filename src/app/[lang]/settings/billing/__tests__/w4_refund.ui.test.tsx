import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { RefundRequestButton } from '@/components/billing/RefundRequestButton';
import BillingHistoryContent from '../history/components/BillingHistoryContent';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { toast } from 'sonner';

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (str: string) => str,
    formatCurrency: (val: number) => `${val.toLocaleString()} 원`,
  }),
}));

describe('W4 Refund UI & History Security Tests', () => {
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

  it('1. 후속 B action API 인계 전 환불 클릭 시 거짓 성공 토스트를 띄우지 않고 고객센터 안내를 제공한다', async () => {
    const payment = {
      id: 'pay-001',
      status: 'PAID',
      refundable_until: new Date(Date.now() + 86400000).toISOString(),
    };

    render(
      <RefundRequestButton
        payment={payment}
        onRefresh={vi.fn()}
        t={(str) => str}
      />
    );

    const refundBtn = screen.getByRole('button', { name: /환불 요청/ });
    expect(refundBtn).toBeDefined();

    fireEvent.click(refundBtn);

    // 거짓 성공(toast.success) 호출 0건 단언
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('고객센터'));
  });

  it('2. 서버에서 REFUNDED 또는 PARTIALLY_REFUNDED 상태인 경우 정확한 배지가 표시된다', async () => {
    const refundedPayment = {
      id: 'pay-002',
      status: 'REFUNDED',
    };

    const { rerender } = render(
      <RefundRequestButton
        payment={refundedPayment}
        onRefresh={vi.fn()}
        t={(str) => str}
      />
    );

    expect(screen.getByText('환불 완료')).toBeDefined();

    const partialPayment = {
      id: 'pay-003',
      status: 'PARTIALLY_REFUNDED',
    };

    rerender(
      <RefundRequestButton
        payment={partialPayment}
        onRefresh={vi.fn()}
        t={(str) => str}
      />
    );

    expect(screen.getByText('부분취소')).toBeDefined();
  });

  it('3. 결제 이력 테이블에서 listColumns 허용 열만 노출되고 원시 결제 비밀 토큰은 유출되지 않는다', async () => {
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/api/v2/r/payments')) {
        return {
          ok: true,
          json: async () => ({
            rows: [
              {
                subscription_invoice_id: 'inv-1234',
                provider: 'portone',
                provider_payment_id: 'portone-tx-999',
                amount_krw: 75000,
                paid_at: '2026-11-09T00:00:00.000Z',
                status: 'PAID',
                created_at: '2026-11-09T00:00:00.000Z',
                raw_secret_token: 'secret_token_leaked_never_show', // 불법 유출 필드
              },
            ],
            limit: 50,
            offset: 0,
          }),
        };
      }
      return { ok: true, json: async () => ({}) };
    }) as any;

    render(<BillingHistoryContent />);

    await waitFor(() => {
      expect(screen.getByText('75,000 원')).toBeDefined();
    });

    // listColumns 밖의 raw_secret_token은 화면 어디에도 나타나지 않아야 함
    expect(screen.queryByText(/secret_token_leaked_never_show/)).toBeNull();
  });
});
