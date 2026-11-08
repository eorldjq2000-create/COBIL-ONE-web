// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import MasterItemsPanel from '../MasterItemsPanel';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', role: 'admin', company_code: 'COMP' }, currentViewBranchId: null }),
}));

vi.mock('@/lib/v2/realtime', () => ({
  subscribeCompanyChanges: () => () => {},
}));

describe('MasterItemsPanel UI (v2)', () => {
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

  it('renders items list with listColumns and rejects phantom columns', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{
            companyId: '11111111-1111-4111-8111-111111111111',
            status: 'ACTIVE',
            validFrom: '2020-01-01',
            validTo: null,
          }],
        });
      }
      if (url.includes('/api/v2/r/uoms')) {
        return jsonResponse({
          rows: [{ id: '99999999-9999-4999-8999-999999999999', row_version: 1, code: 'EA', name: '개' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/items')) {
        return jsonResponse({
          rows: [{
            id: '88888888-8888-4888-8888-888888888888',
            row_version: 1,
            sku: 'SKU-TEST-001',
            name: '테스트부품',
            base_uom_id: '99999999-9999-4999-8999-999999999999',
            safety_stock_qty: '10.000000',
            tracking_type: 'NONE',
            phantom_field: 'PHANTOM_ITEM_COL',
          }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<MasterItemsPanel />);

    await waitFor(() => {
      expect(screen.getByText('SKU-TEST-001')).toBeDefined();
    });
    expect(screen.getByText('테스트부품')).toBeDefined();
    expect(screen.getByText('개')).toBeDefined();
    expect(screen.queryByText('PHANTOM_ITEM_COL')).toBeNull();
  });

  it('submits new item with Idempotency-Key and payload', async () => {
    let capturedBody: any = null;
    let capturedHeaders: Headers | undefined;

    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method?.toUpperCase() ?? 'GET';
      if (url.includes('/api/v2/me')) {
        return jsonResponse({
          memberships: [{
            companyId: '11111111-1111-4111-8111-111111111111',
            status: 'ACTIVE',
            validFrom: '2020-01-01',
            validTo: null,
          }],
        });
      }
      if (url.includes('/api/v2/r/uoms')) {
        return jsonResponse({
          rows: [{ id: '99999999-9999-4999-8999-999999999999', row_version: 1, code: 'EA', name: '개' }],
          limit: 200, offset: 0,
        });
      }
      if (url.includes('/api/v2/r/items')) {
        if (method === 'POST') {
          capturedHeaders = new Headers(init?.headers);
          capturedBody = JSON.parse(String(init?.body));
          return jsonResponse({ id: '77777777-7777-4777-8777-777777777777', row_version: 1 });
        }
        return jsonResponse({ rows: [], limit: 200, offset: 0 });
      }
      return jsonResponse({});
    });

    render(<MasterItemsPanel />);

    await waitFor(() => {
      const btn = screen.getByText('신규 마스터 품목 등록') as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
    });

    fireEvent.click(screen.getByText('신규 마스터 품목 등록'));

    fireEvent.change(screen.getByLabelText(/SKU/), { target: { value: 'SKU-NEW-01' } });
    fireEvent.change(screen.getByLabelText(/품목명/), { target: { value: '신규자재' } });
    fireEvent.change(screen.getByLabelText(/기본단위/), { target: { value: '99999999-9999-4999-8999-999999999999' } });
    fireEvent.change(screen.getByLabelText(/추적 유형/), { target: { value: 'NONE' } });

    fireEvent.click(screen.getByText('품목 저장'));

    await waitFor(() => {
      expect(capturedBody).not.toBeNull();
    });

    expect(capturedHeaders?.get('Idempotency-Key')).toBeTruthy();
    expect(capturedBody.sku).toBe('SKU-NEW-01');
    expect(capturedBody.name).toBe('신규자재');
    expect(capturedBody.base_uom_id).toBe('99999999-9999-4999-8999-999999999999');
    expect(capturedBody.tracking_type).toBe('NONE');
  });
});
