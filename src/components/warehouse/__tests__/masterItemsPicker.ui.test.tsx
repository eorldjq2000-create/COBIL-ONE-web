// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup, renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { useMasterItems } from '@/hooks/useMasterItems';
import { fetchMasterData } from '@/hooks/masterItems/masterItemsFetcher';
import MasterItemsPanel from '../MasterItemsPanel';
import PartiesPanel from '../clients/PartiesPanel';
import LocationManagerModal from '../locations/LocationManagerModal';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ t: (k: string) => k, lang: 'KO', language: 'ko' }),
}));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ appUser: { uid: 'u1', role: 'admin', company_code: 'COMP' }, currentViewBranchId: null }),
}));
vi.mock('@/lib/v2/realtime', () => ({ subscribeCompanyChanges: () => () => {} }));
vi.mock('@/components/common/ModalPortal', () => ({
  default: ({ children }: { children: React.ReactNode }) => <div data-portal="true">{children}</div>,
}));

describe('masterItemsPicker & PATCH ui tests', () => {
  const fetchMock = vi.fn<typeof fetch>();
  let restoreAuth: () => void;
  const companyId = '11111111-1111-4111-8111-111111111111';
  const warehouseId = '11111111-2222-4333-8444-555555555555';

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

  const setupBaseMocks = () => {
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method?.toUpperCase() ?? 'GET';
      if (url.includes('/api/v2/me')) {
        return jsonResponse({ memberships: [{ companyId, status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }] });
      }
      if (url.includes('/api/v2/r/warehouses')) return jsonResponse({ rows: [], limit: 200, offset: 0 });
      if (url.includes('/api/v2/r/items')) {
        return jsonResponse({
          rows: [
            { id: 'item-1', row_version: 1, sku: 'SKU-001', name: '자재A', base_uom_id: 'uom-1', tracking_type: 'NONE' },
            { id: 'item-2', row_version: 1, sku: 'SKU-002', name: '자재B', base_uom_id: 'uom-1', tracking_type: 'NONE' },
          ],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });
  };

  it('useMasterItems returns 2 items with item_name and sku_code mapped from v2', async () => {
    setupBaseMocks();
    const { result } = renderHook(() => useMasterItems());
    await waitFor(() => {
      expect(result.current.items).toHaveLength(2);
    });
    expect(result.current.items[0].item_name).toBe('자재A');
    expect(result.current.items[0].sku_code).toBe('SKU-001');
    expect(result.current.items[1].item_name).toBe('자재B');
    expect(result.current.items[1].sku_code).toBe('SKU-002');
  });

  it('fetchMasterData returns 2 items and does not throw', async () => {
    setupBaseMocks();
    const res = await fetchMasterData('COMP');
    expect(res.items).toHaveLength(2);
    expect(res.items[0].item_name).toBe('자재A');
    expect(res.items[0].sku_code).toBe('SKU-001');
    expect(res.items[1].item_name).toBe('자재B');
    expect(res.items[1].sku_code).toBe('SKU-002');
  });

  it('PATCH items sends changed value and row_version', async () => {
    let capturedBody: any = null;
    let capturedMethod = '';
    let capturedUrl = '';
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method?.toUpperCase() ?? 'GET';
      if (url.includes('/api/v2/me')) {
        return jsonResponse({ memberships: [{ companyId, status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }] });
      }
      if (url.includes('/api/v2/r/uoms')) {
        return jsonResponse({ rows: [{ id: 'uom-1', row_version: 1, code: 'EA', name: '개' }], limit: 200, offset: 0 });
      }
      if (url.includes('/api/v2/r/items')) {
        if (method === 'PATCH') {
          capturedMethod = method;
          capturedUrl = url;
          capturedBody = JSON.parse(String(init?.body));
          return jsonResponse({ id: 'item-1', row_version: 2 });
        }
        return jsonResponse({
          rows: [{ id: 'item-1', row_version: 1, sku: 'SKU-001', name: '자재A', base_uom_id: 'uom-1', tracking_type: 'NONE' }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<MasterItemsPanel />);
    await waitFor(() => expect(screen.getByText('SKU-001')).toBeDefined());
    fireEvent.click(screen.getByText('품목 수정'));
    fireEvent.change(screen.getByLabelText(/품목명/), { target: { value: '자재A-수정' } });
    fireEvent.click(screen.getByText('품목 저장'));
    await waitFor(() => expect(capturedBody).not.toBeNull());
    expect(capturedMethod).toBe('PATCH');
    expect(capturedUrl).toContain('/api/v2/r/items/item-1');
    expect(capturedBody.name).toBe('자재A-수정');
    expect(capturedBody.row_version).toBe(1);
  });

  it('PATCH parties sends changed value and row_version', async () => {
    let capturedBody: any = null;
    let capturedMethod = '';
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method?.toUpperCase() ?? 'GET';
      if (url.includes('/api/v2/me')) {
        return jsonResponse({ memberships: [{ companyId, status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }] });
      }
      if (url.includes('/api/v2/r/parties')) {
        if (method === 'PATCH') {
          capturedMethod = method;
          capturedBody = JSON.parse(String(init?.body));
          return jsonResponse({ id: 'party-1', row_version: 2 });
        }
        return jsonResponse({
          rows: [{ id: 'party-1', row_version: 1, party_code: 'PTY-01', legal_name: '원래상사', trade_name: '상호' }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<PartiesPanel />);
    await waitFor(() => expect(screen.getByText('PTY-01')).toBeDefined());
    fireEvent.click(screen.getByText('거래처 수정'));
    fireEvent.change(screen.getByLabelText(/회사명/), { target: { value: '수정상사' } });
    fireEvent.click(screen.getByText('거래처 저장'));
    await waitFor(() => expect(capturedBody).not.toBeNull());
    expect(capturedMethod).toBe('PATCH');
    expect(capturedBody.legal_name).toBe('수정상사');
    expect(capturedBody.row_version).toBe(1);
  });

  it('PATCH stock-locations sends changed value and row_version', async () => {
    let capturedBody: any = null;
    let capturedMethod = '';
    fetchMock.mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method?.toUpperCase() ?? 'GET';
      if (url.includes('/api/v2/me')) {
        return jsonResponse({ memberships: [{ companyId, status: 'ACTIVE', validFrom: '2020-01-01', validTo: null }] });
      }
      if (url.includes('/api/v2/r/stock-locations')) {
        if (method === 'PATCH') {
          capturedMethod = method;
          capturedBody = JSON.parse(String(init?.body));
          return jsonResponse({ id: 'loc-1', row_version: 2 });
        }
        return jsonResponse({
          rows: [{ id: 'loc-1', row_version: 1, warehouse_id: warehouseId, code: 'L-01', name: '선반1', location_type: 'INTERNAL' }],
          limit: 200, offset: 0,
        });
      }
      return jsonResponse({});
    });

    render(<LocationManagerModal isOpen={true} onClose={() => {}} warehouseId={warehouseId} warehouseName="중앙창고" />);
    await waitFor(() => expect(screen.getByText('L-01')).toBeDefined());
    fireEvent.click(screen.getByText('위치 수정'));
    fireEvent.change(screen.getByLabelText(/위치명/), { target: { value: '선반1-수정' } });
    fireEvent.click(screen.getByText('위치 수정 저장'));
    await waitFor(() => expect(capturedBody).not.toBeNull());
    expect(capturedMethod).toBe('PATCH');
    expect(capturedBody.name).toBe('선반1-수정');
    expect(capturedBody.row_version).toBe(1);
  });
});
