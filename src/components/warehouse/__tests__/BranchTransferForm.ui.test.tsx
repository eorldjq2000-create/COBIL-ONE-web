// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse, deferred } from '@/lib/v2/__tests__/fixtures';
import BranchTransferForm from '../BranchTransferForm';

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
  { id: 'loc-uuid-A', warehouse_id: 'wh-1', code: 'LOC-A', name: '출발 위치 A', location_type: 'INTERNAL' as const },
  { id: 'loc-uuid-B', warehouse_id: 'wh-2', code: 'LOC-B', name: '도착 위치 B', location_type: 'INTERNAL' as const },
];

describe('BranchTransferForm UI (v2)', () => {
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

  it('submits branch transfer to /api/v2/inventory/movements with idempotency key', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/inventory/movements') && init?.method === 'POST') {
        return jsonResponse({ movement: { id: 'mov-transfer-1', status: 'POSTED' } }, 201);
      }
      return jsonResponse({});
    });

    const onSuccess = vi.fn();
    render(
      <BranchTransferForm
        items={mockItems}
        locations={mockLocations}
        onSuccess={onSuccess}
      />
    );

    fireEvent.change(screen.getByLabelText('품목'), { target: { value: 'item-uuid-1' } });
    fireEvent.change(screen.getByLabelText('출발 위치'), { target: { value: 'loc-uuid-A' } });
    fireEvent.change(screen.getByLabelText('도착 위치'), { target: { value: 'loc-uuid-B' } });
    fireEvent.change(screen.getByLabelText('이동 수량'), { target: { value: '5' } });

    const submitBtn = screen.getByRole('button', { name: '재고 이동 실행' });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    const transferCall = fetchMock.mock.calls.find(([input]) => String(input).includes('/api/v2/inventory/movements'));
    expect(transferCall).toBeDefined();
    const [, init] = transferCall!;
    const headers = init?.headers as Headers;
    expect(headers.get('Idempotency-Key')).toBeTruthy();
    const body = JSON.parse(init?.body as string);
    expect(body).toMatchObject({
      item_id: 'item-uuid-1',
      from_location_id: 'loc-uuid-A',
      to_location_id: 'loc-uuid-B',
      quantity: 5,
      movement_type: 'TRANSFER',
    });
  });

  it('blocks submission when departure and arrival locations are the same', async () => {
    const onSuccess = vi.fn();
    render(
      <BranchTransferForm
        items={mockItems}
        locations={mockLocations}
        onSuccess={onSuccess}
      />
    );

    fireEvent.change(screen.getByLabelText('품목'), { target: { value: 'item-uuid-1' } });
    fireEvent.change(screen.getByLabelText('출발 위치'), { target: { value: 'loc-uuid-A' } });
    fireEvent.change(screen.getByLabelText('도착 위치'), { target: { value: 'loc-uuid-A' } });
    fireEvent.change(screen.getByLabelText('이동 수량'), { target: { value: '5' } });

    const submitBtn = screen.getByRole('button', { name: '재고 이동 실행' });
    fireEvent.click(submitBtn);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(screen.getByText('출발 위치와 도착 위치가 같을 수 없습니다.')).toBeDefined();
  });

  it('prevents multiple calls on rapid clicks (연타 방지)', async () => {
    const gate = deferred<Response>();
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/inventory/movements') && init?.method === 'POST') {
        return gate.promise;
      }
      return jsonResponse({});
    });

    const onSuccess = vi.fn();
    render(
      <BranchTransferForm
        items={mockItems}
        locations={mockLocations}
        onSuccess={onSuccess}
      />
    );

    fireEvent.change(screen.getByLabelText('품목'), { target: { value: 'item-uuid-1' } });
    fireEvent.change(screen.getByLabelText('출발 위치'), { target: { value: 'loc-uuid-A' } });
    fireEvent.change(screen.getByLabelText('도착 위치'), { target: { value: 'loc-uuid-B' } });
    fireEvent.change(screen.getByLabelText('이동 수량'), { target: { value: '5' } });

    const submitBtn = screen.getByRole('button', { name: '재고 이동 실행' });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      const postCalls = fetchMock.mock.calls.filter(([input]) => String(input).includes('/api/v2/inventory/movements'));
      expect(postCalls.length).toBe(1);
    });

    gate.resolve(jsonResponse({ movement: { id: 'mov-transfer-1', status: 'POSTED' } }, 201));
    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
  });
});
