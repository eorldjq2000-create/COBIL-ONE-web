// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import StockMovementForm from '../StockMovementForm';
import {
  mockItems,
  mockLocations,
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

describe('StockMovementForm UI (v2) - Validation', () => {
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

  it.each([
    { desc: '빈 품목+수량 5', itemId: '', qty: '5', locId: 'loc-uuid-1' },
    { desc: '품목+수량 0', itemId: 'item-uuid-1', qty: '0', locId: 'loc-uuid-1' },
    { desc: '품목+수량 -1', itemId: 'item-uuid-1', qty: '-1', locId: 'loc-uuid-1' },
  ])('입력 검증: $desc -> POST 0건', async ({ itemId, qty, locId }) => {
    fetchMock.mockImplementation(async (input) => {
      const meRes = handleAuthMe(String(input));
      if (meRes) return meRes;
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
      const meRes = handleAuthMe(String(input));
      if (meRes) return meRes;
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
});
