// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (k: string) => k, formatCurrency: (n: number) => String(n) }) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/lib/v2/client', () => ({
  v2Fetch: vi.fn(async () => null),
  v2List: vi.fn(async () => ({ rows: [], limit: 100, offset: 0 })),
  v2Mutate: vi.fn(async () => ({})),
}));

import { v2List, v2Mutate } from '@/lib/v2/client';
import OrderApprovalsTab from '../OrderApprovalsTab';
import { useSalesDashboardData } from '@/hooks/sales/useSalesDashboardData';

afterEach(() => {
  cleanup();
  vi.mocked(v2Mutate).mockClear();
});

const draftOrder = { id: 'so-9', order_number: 'SO-9', client_name: '', total_amount: 150000, amount: 150000, status: 'DRAFT', created_at: '2026-11-20T00:00:00Z' };

function renderTab() {
  render(<OrderApprovalsTab inventoryOrders={[]} canApproveOrders={true} company_code="COMP_A" loadSalesOrders={vi.fn()} salesOrders={[draftOrder]} />);
}

describe('PGR131 판매주문 결재', () => {
  it('작성(DRAFT) 수주가 승인 대기에 보이고 승인하면 확정 경로를 부른다', async () => {
    renderTab();
    expect(screen.getByText('SO-9')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /승인/ }));
    await waitFor(() => expect(v2Mutate).toHaveBeenCalledTimes(1));
    expect(vi.mocked(v2Mutate).mock.calls[0][0]).toBe('/api/v2/sales-orders/so-9/confirm');
  });

  it('작성(DRAFT) 수주를 반려하면 범용 취소 경로를 부른다', async () => {
    renderTab();
    fireEvent.click(screen.getByRole('button', { name: /반려/ }));
    await waitFor(() => expect(v2Mutate).toHaveBeenCalledTimes(1));
    expect(vi.mocked(v2Mutate).mock.calls[0][0]).toBe('/api/v2/r/sales-orders/so-9/cancel');
  });

  it('수주 자료 금액은 목록의 total_amount_krw 를 읽는다', async () => {
    vi.mocked(v2List).mockResolvedValueOnce({ rows: [{ id: 'abcdef12-0000-0000-0000-000000000000', document_no: 'SO-1', total_amount_krw: '150000', status: 'DRAFT' }], limit: 100, offset: 0 } as never);
    const { result } = renderHook(() => useSalesDashboardData({}));
    await waitFor(() => expect(result.current.salesOrders).toHaveLength(1));
    expect(result.current.salesOrders[0].total_amount).toBe(150000);
    expect(result.current.salesOrders[0].amount).toBe(150000);
  });
});
