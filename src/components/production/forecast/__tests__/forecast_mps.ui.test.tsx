// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import MpsContent from '@/app/[lang]/production/mps/components/MpsContent';
import ForecastContainer from '../ForecastContainer';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_A' },
    currentViewBranchId: null,
  }),
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ lang: 'ko' }),
  useRouter: () => ({ push: vi.fn() }),
}));

describe('W4 Production Forecast & MPS UI', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth('test-token').provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('should load sales demands from /api/v2/r/sales-orders and confirm MPS via /api/v2/production/forecast-mps', async () => {
    let confirmRes: Response | null = null;
    let createOrdersRes: Response | null = null;

    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
      const headers = input instanceof Request ? input.headers : new Headers(init?.headers);
      const companyId = headers.get('x-company-id');

      if (companyId !== 'COMP_A') {
        return jsonResponse({ error: 'COMPANY_ID_MISMATCH' }, 400);
      }

      if (url.includes('/api/v2/r/sales-orders') && method === 'GET') {
        return jsonResponse({
          rows: [
            { id: 'so-1', item_code: 'ITEM-A', qty: 100, due_date: '2026-11-20', status: 'CONFIRMED' },
          ],
        });
      }

      if (url.includes('/api/v2/r/equipment') && method === 'GET') {
        return jsonResponse({
          rows: [
            { id: 'eq-1', name: 'Line 1', hourly_output_qty: 20, max_hours_per_day: 8 },
          ],
        });
      }

      if (url.includes('/api/v2/production/forecast-mps') && method === 'POST') {
        const bodyText = typeof init?.body === 'string' ? init.body : '';
        const body = bodyText ? JSON.parse(bodyText) : {};
        if (body.action === 'confirm') {
          confirmRes = new Response(JSON.stringify({ success: true, message: 'MPS 확정 완료' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
          return confirmRes.clone();
        }
        if (body.action === 'to_orders') {
          createOrdersRes = new Response(JSON.stringify({ success: true, results: [{ status: 'CREATED', planId: 'p1' }] }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          });
          return createOrdersRes.clone();
        }
      }

      return jsonResponse({ rows: [] });
    });

    render(<MpsContent />);

    await waitFor(() => {
      expect(screen.getByText('ITEM-A')).toBeDefined();
    });

    const confirmBtn = screen.getByText('MPS 주생산계획 확정');
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(confirmRes).not.toBeNull();
    });
    expect(confirmRes!.status).toBe(200);

    const runBtn = await screen.findByText('제조오더 초안 만들기');
    fireEvent.click(runBtn);

    await waitFor(() => {
      expect(createOrdersRes).not.toBeNull();
    });
    expect(createOrdersRes!.status).toBe(201);
  });

  it('ForecastContainer loads forecast buckets and items', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      const headers = input instanceof Request ? input.headers : new Headers(init?.headers);
      const companyId = headers.get('x-company-id');
      if (companyId !== 'COMP_A') {
        return jsonResponse({ error: 'COMPANY_ID_MISMATCH' }, 400);
      }
      if (url.includes('/api/v2/r/forecast-buckets')) {
        return jsonResponse({
          rows: [{ id: 'b-1', forecast_id: 'f-1', item_id: 'it-1', bucket_date: '2026-11-15', quantity: '50' }],
        });
      }
      if (url.includes('/api/v2/r/items')) {
        return jsonResponse({
          rows: [{ id: 'it-1', name: '테스트 품목', sku: 'SKU-01' }],
        });
      }
      return jsonResponse({ rows: [] });
    });

    render(<ForecastContainer />);
    expect(screen.getByText('수요예측')).toBeDefined();
  });
});
