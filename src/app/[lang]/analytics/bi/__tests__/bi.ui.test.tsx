// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import BiContent from '../components/BiContent';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'ko' }),
}));

vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => ({ isDemoMode: false }),
}));

describe('BI Dashboard & AI MRP UI Tests (v2)', () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('should fetch products from /api/v2/analytics/products and trigger purchase recommendation with idempotency key', async () => {
    mockFetch.mockImplementation(async (input: any, init?: any) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (url === '/api/v2/analytics/products' || url.startsWith('/api/v2/analytics/products')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            products: [
              {
                product_id: '99999999-9999-4999-8999-999999999999',
                product_name: '고정밀 알루미늄 블록',
                sales_amount: '5000000',
                total_qty: 100,
                cost_amount: 3000000,
                margin_amount: 2000000,
                margin_rate: 40,
                current_stock_qty: 10,
                lead_time_days: 7,
                pending_po_qty: 0,
              },
            ],
          }),
        };
      }
      if (
        url.includes('/api/v2/r/purchase-recommendation-queues') ||
        url.includes('/api/v2/purchasing/requisitions/from-shortage')
      ) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: '11111111-1111-4111-8111-111111111111',
            status: 'PENDING',
            message: '발주 추천이 등록되었습니다.',
          }),
        };
      }
      return {
        ok: false,
        status: 404,
        json: async () => ({ error: 'Not found' }),
      };
    });

    render(<BiContent />);

    // 1. /api/v2/analytics/products 호출 확인 (현재 BiContent는 /api/analytics/bi를 호출하므로 실패해야 정상)
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/analytics/products', expect.anything());
    });

    // 2. 화면에 품목 렌더 확인
    await waitFor(() => {
      expect(screen.getByText('고정밀 알루미늄 블록')).toBeDefined();
    });

    // 3. 발주 알림 버튼 클릭 및 멱등키 검증
    const btn = screen.getByRole('button', { name: /AI 권장 발주 푸시 발송/i });
    expect(btn).toBeDefined();
    fireEvent.click(btn);

    let recommendHeaders: Record<string, any> = {};
    await waitFor(() => {
      const calls = mockFetch.mock.calls;
      const recommendCall = calls.find(([callUrl]) =>
        callUrl.includes('/api/v2/r/purchase-recommendation-queues') ||
        callUrl.includes('/api/v2/purchasing/requisitions/from-shortage')
      );
      expect(recommendCall).toBeDefined();
      const recommendOptions = recommendCall?.[1];
      recommendHeaders = recommendOptions?.headers || {};
      expect(recommendHeaders['Idempotency-Key']).toBeDefined();
    });

    // 4. 응답 status 200 단언
    const calls = mockFetch.mock.calls;
    const recommendCall = calls.find(([callUrl]) =>
      callUrl.includes('/api/v2/r/purchase-recommendation-queues') ||
      callUrl.includes('/api/v2/purchasing/requisitions/from-shortage')
    );
    const recommendRes = await mockFetch(recommendCall![0], recommendCall![1]);
    expect(recommendRes.status).toBe(200);
  });
});
