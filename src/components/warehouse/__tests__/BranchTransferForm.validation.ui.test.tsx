// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import BranchTransferForm from '../BranchTransferForm';
import {
  mockItems,
  mockBranchTransferLocations,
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

describe('BranchTransferForm UI (v2) - Validation', () => {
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

  it('blocks submission when departure and arrival locations are the same', async () => {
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
    fireEvent.change(screen.getByLabelText('도착 위치'), { target: { value: 'loc-uuid-A' } });
    fireEvent.change(screen.getByLabelText('이동 수량'), { target: { value: '5' } });

    const submitBtn = screen.getByRole('button', { name: '재고 이동 실행' });
    fireEvent.click(submitBtn);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(screen.getByText('출발 위치와 도착 위치가 같을 수 없습니다.')).toBeDefined();
  });

  it.each([
    { desc: '빈 품목+수량 5', itemId: '', qty: '5', from: 'loc-uuid-A', to: 'loc-uuid-B' },
    { desc: '품목+수량 0', itemId: 'item-uuid-1', qty: '0', from: 'loc-uuid-A', to: 'loc-uuid-B' },
    { desc: '품목+수량 -1', itemId: 'item-uuid-1', qty: '-1', from: 'loc-uuid-A', to: 'loc-uuid-B' },
  ])('입력 검증: $desc -> POST 0건', async ({ itemId, qty, from, to }) => {
    fetchMock.mockImplementation(async (input) => {
      const meRes = handleAuthMe(String(input));
      if (meRes) return meRes;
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

    if (itemId) fireEvent.change(screen.getByLabelText('품목'), { target: { value: itemId } });
    if (from) fireEvent.change(screen.getByLabelText('출발 위치'), { target: { value: from } });
    if (to) fireEvent.change(screen.getByLabelText('도착 위치'), { target: { value: to } });
    fireEvent.change(screen.getByLabelText('이동 수량'), { target: { value: qty } });

    const submitBtn = screen.getByRole('button', { name: '재고 이동 실행' });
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
      <BranchTransferForm
        items={mockItems}
        locations={mockBranchTransferLocations}
        onSuccess={onSuccess}
      />
    );

    fireEvent.change(screen.getByLabelText('품목'), { target: { value: 'item-uuid-1' } });
    fireEvent.change(screen.getByLabelText('출발 위치'), { target: { value: 'loc-uuid-A' } });
    fireEvent.change(screen.getByLabelText('도착 위치'), { target: { value: 'loc-uuid-B' } });
    fireEvent.change(screen.getByLabelText('이동 수량'), { target: { value: '1e309' } });

    const submitBtn = screen.getByRole('button', { name: '재고 이동 실행' });
    fireEvent.click(submitBtn);

    const postCalls = fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(postCalls.length).toBe(0);
    expect(onSuccess).not.toHaveBeenCalled();
  });
});
