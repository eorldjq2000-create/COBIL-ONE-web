import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { ids, item, order, receipt, resourceFetch, warehouse } from '@/hooks/inventory/__tests__/v2Fixtures';
import InboundInspectContent from '../components/InboundInspectContent';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ appUser: { uid: 'u1' }, currentViewBranchId: null }) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock('@/hooks/useLocalizedRouter', () => ({ useLocalizedRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('@/lib/v2/realtime', () => ({ subscribeCompanyChanges: vi.fn(() => vi.fn()) }));

describe('입고 검사 v2 조회', () => {
  let restore: () => void;
  beforeEach(() => { restore = setAuthProviderForTest(fakeAuth().provider); });
  afterEach(() => { cleanup(); restore(); vi.unstubAllGlobals(); });
  const records = () => ({
    'purchase-orders': [order], parties: [{ id: ids.party, party_code: 'SUP-01', legal_name: '실제 공급처', trade_name: null }],
    items: [item], warehouses: [warehouse],
    'purchase-order-lines': [{ id: ids.line, purchase_order_id: ids.order, line_no: 1,
      item_id: ids.item, quantity: '12.500000', unit_price: '100', supply_amount_krw: '1250' }],
    'goods-receipts': [receipt],
    'goods-receipt-lines': [{ id: ids.line, goods_receipt_id: ids.receipt, purchase_order_line_id: ids.line,
      item_id: ids.item, received_quantity: '10.5', accepted_quantity: '9.25', rejected_quantity: '1.25', location_id: ids.location }],
  });

  it('발주·품목·공급처를 실제 열로 연결하며 입력을 받지 않는 검수 단계는 막는다', async () => {
    const fetchMock = resourceFetch(records());
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const response = await original(input, init);
      const body = await response.json();
      if (String(input).includes('/r/parties?')) body.rows[0].name = '가짜 공급처';
      if (String(input).includes('/r/purchase-orders?')) body.rows[0].items = [{ item_name: '가짜 자재', qty: 999 }];
      return jsonResponse(body);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<InboundInspectContent />);
    expect(await screen.findByRole('option', { name: 'PO-2026-001 · 실제 공급처' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('구매 발주서(PO) 선택'), { target: { value: ids.order } });
    expect(await screen.findByText('정상 자재')).toBeTruthy();
    expect(screen.getByText('12.500000')).toBeTruthy();
    expect(screen.getByText('발주 창고: 실제 창고')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('입고 내역 선택'), { target: { value: ids.receipt } });
    expect(await screen.findByText('9.25')).toBeTruthy();
    expect(screen.getByText('10.5')).toBeTruthy();
    expect(screen.getByText('1.25')).toBeTruthy();
    const send = screen.getByRole('button', { name: '검수 결과 전송 준비 중' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.click(send);
    expect(fetchMock.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => new URL(String(url), 'https://test.local').searchParams
      .get('purchase_order_id') === ids.order)).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => new URL(String(url), 'https://test.local').searchParams
      .get('goods_receipt_id') === ids.receipt)).toBe(true);
    expect(screen.queryByText('가짜 자재')).toBeNull();
    expect(screen.queryByText('가짜 공급처')).toBeNull();
    expect(screen.queryByRole('spinbutton')).toBeNull();
  });

  it('발주 해제 때 이전 검사 행을 숨기고 선택 없는 행 요청을 보내지 않는다', async () => {
    const fetchMock = resourceFetch(records());
    vi.stubGlobal('fetch', fetchMock);
    render(<InboundInspectContent />);
    await screen.findByRole('option', { name: /PO-2026-001/ });
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/purchase-order-lines?'))).toBe(false);
    fireEvent.change(screen.getByLabelText('구매 발주서(PO) 선택'), { target: { value: ids.order } });
    await screen.findByText('12.500000');
    fireEvent.change(screen.getByLabelText('구매 발주서(PO) 선택'), { target: { value: '' } });
    expect(screen.queryByText('12.500000')).toBeNull();
    expect(screen.queryByLabelText('입고 내역 선택')).toBeNull();
    await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/purchase-order-lines?'))).toHaveLength(1));
  });
});
