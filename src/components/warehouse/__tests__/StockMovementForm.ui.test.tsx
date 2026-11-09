// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import StockMovementForm from '../StockMovementForm';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_01' },
    currentViewBranchId: null,
  }),
}));

const mockItems = [
  { id: 'item-uuid-1', sku: 'ITEM-01', name: '자재 A', base_uom_id: 'uom-1', tracking_type: 'NONE' as const },
];
const mockLocations = [
  { id: 'loc-uuid-1', warehouse_id: 'wh-1', code: 'LOC-A', name: '위치 A', location_type: 'INTERNAL' as const },
];

describe('StockMovementForm UI (v2)', () => {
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
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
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
    expect(headers.get('x-company-id')).toBe('11111111-1111-4111-8111-111111111111');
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
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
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
    expect(headers.get('x-company-id')).toBe('11111111-1111-4111-8111-111111111111');
    const body = JSON.parse(init?.body as string);
    expect(body).toMatchObject({
      item_id: 'item-uuid-1',
      to_location_id: 'loc-uuid-1',
      quantity: 12,
    });
  });

  it.each([
    { desc: '빈 품목+수량 5', itemId: '', qty: '5', locId: 'loc-uuid-1' },
    { desc: '품목+수량 0', itemId: 'item-uuid-1', qty: '0', locId: 'loc-uuid-1' },
    { desc: '품목+수량 -1', itemId: 'item-uuid-1', qty: '-1', locId: 'loc-uuid-1' },
  ])('입력 검증: $desc -> POST 0건', async ({ itemId, qty, locId }) => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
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

    if (itemId) fireEvent.change(screen.getByLabelText('품목'), { target: { value: itemId } });
    if (locId) fireEvent.change(screen.getByLabelText('출고 위치'), { target: { value: locId } });
    fireEvent.change(screen.getByLabelText('출고 수량'), { target: { value: qty } });

    const submitBtn = screen.getByRole('button', { name: '출고 확정' });
    fireEvent.click(submitBtn);

    const postCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(postCalls.length).toBe(0);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('rejects infinite quantity (1e309) via Number.isFinite check -> POST 0건', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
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
    fireEvent.change(screen.getByLabelText('출고 수량'), { target: { value: '1e309' } });

    const submitBtn = screen.getByRole('button', { name: '출고 확정' });
    fireEvent.click(submitBtn);

    const postCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(postCalls.length).toBe(0);
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('reuses idempotency key on resubmission after network error', async () => {
    let attempts = 0;
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/inventory/movements') && init?.method === 'POST') {
        attempts++;
        if (attempts <= 2) {
          throw new TypeError('Network request failed');
        }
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

    // 1st click fails with Network request failed
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText('Network request failed')).toBeDefined();
    });

    // 2nd click succeeds with same input
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    const postCalls = fetchMock.mock.calls.filter(([input, init]) => init?.method === 'POST' && String(input).includes('/api/v2/inventory/movements'));
    expect(postCalls.length).toBeGreaterThanOrEqual(2);

    const keyFirst = new Headers(postCalls[0][1]?.headers).get('Idempotency-Key');
    const keyLast = new Headers(postCalls[postCalls.length - 1][1]?.headers).get('Idempotency-Key');
    expect(keyFirst).toBeTruthy();
    expect(keyFirst).toBe(keyLast);
  });
});
