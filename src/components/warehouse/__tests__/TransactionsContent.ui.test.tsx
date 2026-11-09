// @vitest-environment jsdom
import React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import TransactionsContent from '../TransactionsContent';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', role: 'admin', company_code: 'COMP_01' },
    currentViewBranchId: null,
  }),
}));

vi.mock('@/lib/v2/realtime', () => ({
  subscribeCompanyChanges: () => () => {},
}));

describe('TransactionsContent UI (v2)', () => {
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

  it('renders transactions page with action buttons and opens receipt/issue forms', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/r/items')) {
        return jsonResponse({
          rows: [{ id: 'item-1', row_version: 1, sku: 'SKU-01', name: '자재 1', tracking_type: 'NONE' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/stock-locations')) {
        return jsonResponse({
          rows: [{ id: 'loc-1', row_version: 1, warehouse_id: 'wh-1', code: 'LOC-1', name: '위치 1', location_type: 'INTERNAL' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/stock-movements')) {
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    render(<TransactionsContent />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '입고 등록' })).toBeDefined();
      expect(screen.getByRole('button', { name: '출고 등록' })).toBeDefined();
    });

    expect(screen.getByText('엑셀 붙여넣기·오프라인 동기화는 준비 중입니다.')).toBeDefined();

    // Open receipt form
    fireEvent.click(screen.getByRole('button', { name: '입고 등록' }));
    expect(screen.getByLabelText('품목')).toBeDefined();
    expect(screen.getByLabelText('입고 위치')).toBeDefined();
    expect(screen.getByLabelText('입고 수량')).toBeDefined();
    expect(screen.getByRole('button', { name: '입고 확정' })).toBeDefined();

    // Open issue form
    fireEvent.click(screen.getByRole('button', { name: '출고 등록' }));
    expect(screen.getByLabelText('품목')).toBeDefined();
    expect(screen.getByLabelText('출고 위치')).toBeDefined();
    expect(screen.getByLabelText('출고 수량')).toBeDefined();
    expect(screen.getByRole('button', { name: '출고 확정' })).toBeDefined();
  });

  it('저장 성공 → /api/v2/r/stock-movements GET 횟수 증가 + 새 행 표시', async () => {
    let saved = false;
    let movementsGetCount = 0;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{ companyId: '11111111-1111-4111-8111-111111111111', status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }],
        });
      }
      if (url.includes('/api/v2/r/items')) {
        return jsonResponse({
          rows: [{ id: 'item-1', row_version: 1, sku: 'SKU-01', name: '자재 1', tracking_type: 'NONE' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/stock-locations')) {
        return jsonResponse({
          rows: [{ id: 'loc-1', row_version: 1, warehouse_id: 'wh-1', code: 'LOC-1', name: '위치 1', location_type: 'INTERNAL' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/stock-receipts') && init?.method === 'POST') {
        const reqHeaders = new Headers(init.headers);
        if (!reqHeaders.get('x-company-id')) {
          return jsonResponse({ error: 'COMPANY_ID_REQUIRED' }, 400);
        }
        saved = true;
        return jsonResponse({ receipt: { id: 'rec-1', status: 'POSTED' } }, 201);
      }
      if (url.includes('/api/v2/r/stock-movements') && (!init?.method || init.method === 'GET')) {
        movementsGetCount++;
        if (!saved) {
          return jsonResponse({ rows: [], limit: 200, offset: 0 });
        }
        return jsonResponse({
          rows: [{
            id: 'mov-new-1',
            movement_no: 'MOV-20261109-001',
            item_id: 'item-1',
            quantity: 10,
            movement_date: '2026-11-09',
            movement_type: 'RECEIPT',
            from_location_id: null,
            to_location_id: 'loc-1',
            source_type: 'MANUAL',
            row_version: 1,
          }],
          limit: 200,
          offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<TransactionsContent />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '입고 등록' })).toBeDefined();
    });

    const initialGetCount = movementsGetCount;
    expect(initialGetCount).toBeGreaterThanOrEqual(1);

    // Open receipt form
    fireEvent.click(screen.getByRole('button', { name: '입고 등록' }));

    fireEvent.change(screen.getByLabelText('품목'), { target: { value: 'item-1' } });
    fireEvent.change(screen.getByLabelText('입고 위치'), { target: { value: 'loc-1' } });
    fireEvent.change(screen.getByLabelText('입고 수량'), { target: { value: '10' } });

    const submitBtn = screen.getByRole('button', { name: '입고 확정' });
    await waitFor(() => expect((submitBtn as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(submitBtn);

    // 저장 성공 후 새 행 표시 및 GET 횟수 증가 확인
    await waitFor(() => {
      expect(screen.getByText('MOV-20261109-001')).toBeDefined();
    });
    expect(movementsGetCount).toBeGreaterThan(initialGetCount);
    expect(screen.queryByLabelText('입고 수량')).toBeNull();
  });
});
