import React from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { subscribeCompanyChanges } from '@/lib/v2/realtime';
import { balance, ids, item, order, receipt, resourceFetch } from '@/hooks/inventory/__tests__/v2Fixtures';
import InboundContent from '../components/InboundContent';

const auth = vi.hoisted(() => ({ appUser: { uid: 'u1', company_code: 'LEGACY' }, currentViewBranchId: null as string | null }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock('@/hooks/useLocalizedRouter', () => ({ useLocalizedRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('@/lib/v2/realtime', () => ({ subscribeCompanyChanges: vi.fn(() => vi.fn()) }));

describe('입고 v2 조회', () => {
  let restore: () => void;
  beforeEach(() => { restore = setAuthProviderForTest(fakeAuth().provider); auth.currentViewBranchId = null; });
  afterEach(() => { cleanup(); restore(); vi.unstubAllGlobals(); });
  const records = () => ({ 'goods-receipts': [receipt], 'purchase-orders': [order], items: [item], 'stock-balances': [balance] });

  it('실제 열과 품목 이름을 표시하고 지어낸 필드·완료 상태를 사용하지 않는다', async () => {
    const fetchMock = resourceFetch(records());
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const response = await original(input, init);
      const body = await response.json();
      if (String(input).includes('/r/items?')) body.rows[0].item_name = '가짜 품목';
      if (String(input).includes('/r/goods-receipts?')) body.rows[0].order_number = '가짜 발주';
      return jsonResponse(body);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<InboundContent />);
    expect(await screen.findByText('GR-2026-001')).toBeTruthy();
    expect(screen.getByText('PO-2026-001')).toBeTruthy();
    expect(screen.getByText('PENDING_QC')).toBeTruthy();
    expect(await screen.findByText('정상 자재')).toBeTruthy();
    expect(screen.getByText('전산 재고 수량: 1.25')).toBeTruthy();
    expect(screen.getByText('안전재고: 2.5')).toBeTruthy();
    expect(screen.getByText('보충 요망')).toBeTruthy();
    expect(screen.queryByText('가짜 품목')).toBeNull();
    expect(screen.queryByText('가짜 발주')).toBeNull();
    expect(screen.queryByText('입고 완료')).toBeNull();
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/v2/r/')).every(([, init]) =>
      new Headers(init?.headers).get('x-company-id') === ids.company)).toBe(true);
  });

  it('실시간 서버 키로 다시 조회하고 지점 전환 시 이전 재고를 즉시 숨긴다', async () => {
    const data = records();
    const fetchMock = resourceFetch(data);
    vi.stubGlobal('fetch', fetchMock);
    const view = render(<InboundContent />);
    await screen.findByText('정상 자재');
    const call = vi.mocked(subscribeCompanyChanges).mock.calls.at(-1)!;
    expect(call[0]).toBe(ids.company);
    data.items[0] = { ...item, name: '갱신 자재' };
    await act(async () => { call[1]({ resource_type: 'item' } as Parameters<typeof call[1]>[0]); });
    await screen.findByText('갱신 자재');
    auth.currentViewBranchId = ids.branch;
    view.rerender(<InboundContent />);
    expect(screen.queryByText('갱신 자재')).toBeNull();
    await screen.findByText('갱신 자재');
    expect(fetchMock.mock.calls.some(([, init]) => new Headers(init?.headers).get('x-branch-id') === ids.branch)).toBe(true);
  });

  it('조회 실패와 없는 재고를 0으로 표시하지 않는다', async () => {
    const data = records();
    data['stock-balances'] = [];
    vi.stubGlobal('fetch', resourceFetch(data));
    const view = render(<InboundContent />);
    await screen.findByText('재고 정보 없음', { exact: false });
    expect(screen.queryByText('전산 재고 수량: 0')).toBeNull();
    const fetchMock = resourceFetch(records());
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((input, init) => String(input).includes('/r/stock-balances?')
      ? Promise.resolve(jsonResponse({ error: { code: 'DENIED' } }, 403)) : original(input, init));
    vi.stubGlobal('fetch', fetchMock);
    auth.currentViewBranchId = ids.branch;
    view.rerender(<InboundContent />);
    expect(await screen.findByText('재고 현황을 불러오지 못했습니다.')).toBeTruthy();
    expect(screen.queryByText('전산 재고 수량: 0')).toBeNull();
  });

  it('잘못된 지점 범위에서는 목록 요청을 보내지 않는다', async () => {
    auth.currentViewBranchId = '임의 지점';
    const fetchMock = resourceFetch(records());
    vi.stubGlobal('fetch', fetchMock);
    render(<InboundContent />);
    await screen.findByRole('alert');
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(String(fetchMock.mock.calls[0][0])).toBe('/api/v2/me');
  });
});
