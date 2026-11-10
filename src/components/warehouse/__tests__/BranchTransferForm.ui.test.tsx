// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse, deferred } from '@/lib/v2/__tests__/fixtures';
import BranchTransferForm from '../BranchTransferForm';
import {
  mockItems,
  mockBranchTransferLocations,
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

describe('BranchTransferForm UI (v2) - Submission & Rapid Click', () => {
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

  it('submits branch transfer to /api/v2/inventory/movements with idempotency key and company header', async () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const meRes = handleAuthMe(url);
      if (meRes) return meRes;
      if (url.includes('/api/v2/inventory/movements') && init?.method === 'POST') {
        const reqHeaders = new Headers(init.headers);
        if (!reqHeaders.get('x-company-id')) {
          return jsonResponse({ error: 'COMPANY_ID_REQUIRED' }, 400);
        }
        return jsonResponse({ movement: { id: 'mov-transfer-1', status: 'POSTED' } }, 201);
      }
      return jsonResponse({});
    });

    const onSuccess = vi.fn();
    render(
      <BranchTransferForm
        items={mockItems}
        locations={mockBranchTransferLocations}
        onSuccess={onSuccess}
      />
    );

    fireEvent.change(screen.getByLabelText('품목'), { target: { value: 'item-uuid-1' } });
    fireEvent.change(screen.getByLabelText('출발 위치'), { target: { value: 'loc-uuid-A' } });
    fireEvent.change(screen.getByLabelText('도착 위치'), { target: { value: 'loc-uuid-B' } });
    fireEvent.change(screen.getByLabelText('이동 수량'), { target: { value: '5' } });

    const submitBtn = screen.getByRole('button', { name: '재고 이동 실행' });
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
      from_location_id: 'loc-uuid-A',
      to_location_id: 'loc-uuid-B',
      quantity: 5,
      movement_type: 'TRANSFER',
    });
  });

  it('prevents multiple calls on rapid clicks (연타 방지)', async () => {
    const gate = deferred<Response>();
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const meRes = handleAuthMe(url);
      if (meRes) return meRes;
      if (url.includes('/api/v2/inventory/movements') && init?.method === 'POST') {
        const reqHeaders = new Headers(init.headers);
        if (!reqHeaders.get('x-company-id')) {
          return jsonResponse({ error: 'COMPANY_ID_REQUIRED' }, 400);
        }
        return gate.promise;
      }
      return jsonResponse({});
    });

    const onSuccess = vi.fn();
    render(
      <BranchTransferForm
        items={mockItems}
        locations={mockBranchTransferLocations}
        onSuccess={onSuccess}
      />
    );

    fireEvent.change(screen.getByLabelText('품목'), { target: { value: 'item-uuid-1' } });
    fireEvent.change(screen.getByLabelText('출발 위치'), { target: { value: 'loc-uuid-A' } });
    fireEvent.change(screen.getByLabelText('도착 위치'), { target: { value: 'loc-uuid-B' } });
    fireEvent.change(screen.getByLabelText('이동 수량'), { target: { value: '5' } });

    const submitBtn = screen.getByRole('button', { name: '재고 이동 실행' });
    await waitFor(() => expect((submitBtn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      const postCalls = fetchMock.mock.calls.filter(([input, init]) => init?.method === 'POST' && String(input).includes('/api/v2/inventory/movements'));
      expect(postCalls.length).toBe(1);
    });

    gate.resolve(jsonResponse({ movement: { id: 'mov-transfer-1', status: 'POSTED' } }, 201));
    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
  });
});
