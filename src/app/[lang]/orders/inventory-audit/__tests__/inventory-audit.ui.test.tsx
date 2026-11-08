import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { ids, item, location, resourceFetch, warehouse } from '@/hooks/inventory/__tests__/v2Fixtures';
import InventoryAuditContent from '../components/InventoryAuditContent';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ appUser: { uid: 'u1' }, currentViewBranchId: null }) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock('@/hooks/useLocalizedRouter', () => ({ useLocalizedRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('@/lib/v2/realtime', () => ({ subscribeCompanyChanges: vi.fn(() => vi.fn()) }));

describe('재고 실사 v2 조회', () => {
  let restore: () => void;
  beforeEach(() => { restore = setAuthProviderForTest(fakeAuth().provider); });
  afterEach(() => { cleanup(); restore(); vi.unstubAllGlobals(); });
  const records = () => ({
    'inventory-counts': [{ id: ids.count, document_no: 'CNT-2026-001', warehouse_id: ids.warehouse,
      count_date: '2026-11-03', status: 'COUNTING' }],
    'inventory-count-lines': [
      { id: ids.line, inventory_count_id: ids.count, item_id: ids.item, location_id: ids.location,
        lot_id: null, system_quantity: '10.75', counted_quantity: '9.5' },
      { id: ids.receipt, inventory_count_id: ids.count, item_id: ids.item, location_id: ids.location,
        lot_id: null, system_quantity: '2', counted_quantity: null },
    ],
    items: [item], warehouses: [warehouse], 'stock-locations': [location],
  });

  it('같은 품목의 여러 실사 행을 유지하고 미계수·소수 차이를 정확히 표시한다', async () => {
    const fetchMock = resourceFetch(records());
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const response = await original(input, init);
      const body = await response.json();
      if (String(input).includes('/r/inventory-counts?')) body.rows[0].total_loss = '가짜 손실';
      return jsonResponse(body);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<InventoryAuditContent />);
    await screen.findByRole('option', { name: /CNT-2026-001.*실제 창고.*COUNTING/ });
    fireEvent.change(screen.getByLabelText('실사 내역 선택'), { target: { value: ids.count } });
    const table = await screen.findByRole('table');
    expect(within(table).getAllByText('정상 자재')).toHaveLength(2);
    expect(within(table).getAllByText('실제 위치')).toHaveLength(2);
    expect(within(table).getByText('-1.25')).toBeTruthy();
    expect(within(table).getAllByText('미계수')).toHaveLength(2);
    expect(screen.queryByText('가짜 손실')).toBeNull();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    for (const label of ['실사 전표 상신 준비 중', 'CFO 2차 승인 준비 중']) {
      const button = screen.getByRole('button', { name: label }) as HTMLButtonElement;
      expect(button.disabled).toBe(true);
      fireEvent.click(button);
    }
    expect(fetchMock.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => new URL(String(url), 'https://test.local').searchParams
      .get('inventory_count_id') === ids.count)).toBe(true);
  });

  it('실사 행 조회 실패를 빈 목록이나 정상 결과로 표시하지 않는다', async () => {
    const fetchMock = resourceFetch(records());
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((input, init) => String(input).includes('/r/inventory-count-lines?')
      ? Promise.resolve(jsonResponse({ error: { code: 'DENIED' } }, 403)) : original(input, init));
    vi.stubGlobal('fetch', fetchMock);
    render(<InventoryAuditContent />);
    await screen.findByRole('option', { name: /CNT-2026-001/ });
    fireEvent.change(screen.getByLabelText('실사 내역 선택'), { target: { value: ids.count } });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('실사 품목 내역이 없습니다.')).toBeNull();
  });
});
