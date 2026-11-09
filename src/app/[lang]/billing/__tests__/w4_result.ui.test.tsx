import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { BillingSuccessView } from '../success/components/BillingSuccessView';
import { setAuthProviderForTest } from '@/lib/v2/auth';

let mockSearchParams = new URLSearchParams('paymentId=forged_hack_999&amount=5000000&status=PAID');

vi.mock('next/navigation', () => ({
  useSearchParams: () => mockSearchParams,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (str: string) => str }),
}));

describe('W4 Result UI Security & Verification Test', () => {
  let restoreAuth: (() => void) | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    mockSearchParams = new URLSearchParams('paymentId=forged_hack_999&amount=5000000&status=PAID');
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

  it('1. success URL의 paymentId/금액/status만 조작했는데 성공·권리가 표시되는 취약점을 차단한다 (RED 검증)', async () => {
    // 서버 원장 조회(/api/v2/billing/rights 또는 /api/v2/r/payments)에서 결제 미확정(빈 결과) 응답
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/api/v2/billing/rights')) {
        return {
          ok: true,
          json: async () => ({
            companyId: '11111111-1111-1111-1111-111111111111',
            memberId: '22222222-2222-2222-2222-222222222222',
            subscription: null,
            seatAssigned: false,
            modules: {},
            maxStaff: null,
            maxLists: null,
            aiTokenBalance: 0,
          }),
        };
      }
      if (url.includes('/api/v2/r/payments')) {
        return {
          ok: true,
          json: async () => ({ rows: [], limit: 50, offset: 0 }),
        };
      }
      return { ok: false, status: 404, json: async () => ({ error: 'Not found' }) };
    }) as any;

    render(<BillingSuccessView />);

    // 조작된 URL 힌트만으로는 성공 처리가 되지 않아야 하며, 성공 문구가 없어야 한다.
    await waitFor(() => {
      expect(screen.queryByText('결제가 완료되었습니다!')).toBeNull();
    });
    expect(screen.getByText(/결제 실패|결제 정보/)).toBeDefined();
  });

  it('2. 서버 원장에서 정상 승인 확인 시에만 결제 완료 문구 및 권리가 노출된다', async () => {
    mockSearchParams = new URLSearchParams('paymentId=real_payment_123');
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('/api/v2/billing/rights')) {
        return {
          ok: true,
          json: async () => ({
            companyId: '11111111-1111-1111-1111-111111111111',
            memberId: '22222222-2222-2222-2222-222222222222',
            subscription: {
              id: '33333333-3333-3333-3333-333333333333',
              status: 'ACTIVE',
              planCode: 'pro',
            },
            seatAssigned: true,
            modules: { core: { status: 'ACTIVE', expiresAt: '2026-12-31' } },
            maxStaff: 50,
            maxLists: 100,
            aiTokenBalance: 50000,
          }),
        };
      }
      if (url.includes('/api/v2/r/payments')) {
        return {
          ok: true,
          json: async () => ({
            rows: [
              {
                subscription_invoice_id: '44444444-4444-4444-4444-444444444444',
                provider: 'portone',
                provider_payment_id: 'real_payment_123',
                amount_krw: 150000,
                paid_at: '2026-11-09T00:00:00.000Z',
                status: 'PAID',
                created_at: '2026-11-09T00:00:00.000Z',
              },
            ],
            limit: 50,
            offset: 0,
          }),
        };
      }
      return { ok: false, status: 404, json: async () => ({ error: 'Not found' }) };
    }) as any;

    render(<BillingSuccessView />);

    await waitFor(() => {
      expect(screen.getByText('결제가 완료되었습니다!')).toBeDefined();
    });
  });
});
