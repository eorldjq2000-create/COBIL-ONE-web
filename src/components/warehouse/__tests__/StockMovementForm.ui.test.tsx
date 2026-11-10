// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import StockMovementForm from '../StockMovementForm';
import {
  mockItems,
  mockLocations,
  TEST_COMPANY_ID,
  handleAuthMe,
} from './warehouseFormTestSupport';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_01' },
    currentViewBranchId: null,
  }),
}));

describe('StockMovementForm UI (v2) - Issue & Receipt Submission', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;

  beforeEach(() => {
    restoreAuth = setAuthProviderForTest(fakeAuth().provider);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    restoreAuth();
    vi.unstubAllGlobals();
  });

  it('submits issue movement to /api/v2/inventory/movements with idempotency key and company header', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const meRes = handleAuthMe(url);
      if (meRes) return meRes;
      if (url.includes('/api/v2/inventory/movements') && init?.method === 'POST') {
        const reqHeaders = new Headers(init.headers);
        if (!reqHeaders.get('x-company-id')) {
          return jsonResponse({ error: 'COMPANY_ID_REQUIRED' }, 400);
        }
        return jsonResponse({ movement: { id: 'mov-1', status: 'POSTED' } }, 201);
      }
      return jsonResponse({});
    });

    const onSuccess = vi.fn();
    render(
      <StockMovementForm
        mode="ISSUE"
        items={mockItems}
        locations={mockLocations}
        onSuccess={onSuccess}
      />
    );

    fireEvent.change(screen.getByLabelText('품목'), { target: { value: 'item-uuid-1' } });
    fireEvent.change(screen.getByLabelText('출고 위치'), { target: { value: 'loc-uuid-1' } });
    fireEvent.change(screen.getByLabelText('출고 수량'), { target: { value: '5' } });

    const submitBtn = screen.getByRole('button', { name: '출고 확정' });
    await waitFor(() => expect((submitBtn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    const postCalls = fetchMock.mock.calls.filter(([input, init]) => init?.method === 'POST' && String(input).includes('/api/v2/inventory/movements'));
    expect(postCalls.length).toBe(1);

    const [, init] = postCalls[0];
    const headers = new Headers(init?.headers);
    expect(headers.get('Idempotency-Key')).toBeTruthy();
    expect(headers.get('x-company-id')).toBe(TEST_COMPANY_ID);
    const body = JSON.parse(init?.body as string);
    expect(body).toMatchObject({
      item_id: 'item-uuid-1',
      from_location_id: 'loc-uuid-1',
      quantity: 5,
      movement_type: 'ISSUE',
    });
  });

  it('submits receipt movement to /api/v2/stock-receipts with idempotency key and company header', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const meRes = handleAuthMe(url);
      if (meRes) return meRes;
      if (url.includes('/api/v2/stock-receipts') && init?.method === 'POST') {
        const reqHeaders = new Headers(init.headers);
        if (!reqHeaders.get('x-company-id')) {
          return jsonResponse({ error: 'COMPANY_ID_REQUIRED' }, 400);
        }
        return jsonResponse({ receipt: { id: 'rec-1', status: 'POSTED' } }, 201);
      }
      return jsonResponse({});
    });

    const onSuccess = vi.fn();
    render(
      <StockMovementForm
        mode="RECEIPT"
        items={mockItems}
        locations={mockLocations}
        onSuccess={onSuccess}
      />
    );

    fireEvent.change(screen.getByLabelText('품목'), { target: { value: 'item-uuid-1' } });
    fireEvent.change(screen.getByLabelText('입고 위치'), { target: { value: 'loc-uuid-1' } });
    fireEvent.change(screen.getByLabelText('입고 수량'), { target: { value: '12' } });

    const submitBtn = screen.getByRole('button', { name: '입고 확정' });
    await waitFor(() => expect((submitBtn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    const postCalls = fetchMock.mock.calls.filter(([input, init]) => init?.method === 'POST' && String(input).includes('/api/v2/stock-receipts'));
    expect(postCalls.length).toBe(1);

    const [, init] = postCalls[0];
    const headers = new Headers(init?.headers);
    expect(headers.get('Idempotency-Key')).toBeTruthy();
    expect(headers.get('x-company-id')).toBe(TEST_COMPANY_ID);
    const body = JSON.parse(init?.body as string);
    expect(body).toMatchObject({
      item_id: 'item-uuid-1',
      to_location_id: 'loc-uuid-1',
      quantity: 12,
    });
  });
});
