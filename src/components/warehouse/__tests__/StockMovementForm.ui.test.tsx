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

  it('submits issue movement to /api/v2/inventory/movements with idempotency key', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/inventory/movements') && init?.method === 'POST') {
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
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    const movementCall = fetchMock.mock.calls.find(([input]) => String(input).includes('/api/v2/inventory/movements'));
    expect(movementCall).toBeDefined();
    const [, init] = movementCall!;
    const headers = init?.headers as Headers;
    expect(headers.get('Idempotency-Key')).toBeTruthy();
    const body = JSON.parse(init?.body as string);
    expect(body).toMatchObject({
      item_id: 'item-uuid-1',
      from_location_id: 'loc-uuid-1',
      quantity: 5,
      movement_type: 'ISSUE',
    });
  });

  it('submits receipt movement to /api/v2/stock-receipts with idempotency key', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/stock-receipts') && init?.method === 'POST') {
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
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    const receiptCall = fetchMock.mock.calls.find(([input]) => String(input).includes('/api/v2/stock-receipts'));
    expect(receiptCall).toBeDefined();
    const [, init] = receiptCall!;
    const headers = init?.headers as Headers;
    expect(headers.get('Idempotency-Key')).toBeTruthy();
    const body = JSON.parse(init?.body as string);
    expect(body).toMatchObject({
      item_id: 'item-uuid-1',
      to_location_id: 'loc-uuid-1',
      quantity: 12,
    });
  });

  it('rejects sending when quantity is 0, negative, or item is empty', async () => {
    const onSuccess = vi.fn();
    render(
      <StockMovementForm
        mode="ISSUE"
        items={mockItems}
        locations={mockLocations}
        onSuccess={onSuccess}
      />
    );

    fireEvent.change(screen.getByLabelText('품목'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('출고 위치'), { target: { value: 'loc-uuid-1' } });
    fireEvent.change(screen.getByLabelText('출고 수량'), { target: { value: '0' } });

    const submitBtn = screen.getByRole('button', { name: '출고 확정' });
    fireEvent.click(submitBtn);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
