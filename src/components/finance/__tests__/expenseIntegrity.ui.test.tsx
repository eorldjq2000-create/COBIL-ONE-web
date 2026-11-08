import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { ids, resourceFetch } from '@/hooks/inventory/__tests__/v2Fixtures';
import { expenseRecords } from './expenseFixtures';
import ExpenseCalendarTab from '../ExpenseCalendarTab';

const route = vi.hoisted(() => ({ params: new URLSearchParams('month=2026-11') }));
vi.mock('next/navigation', () => ({ useSearchParams: () => route.params,
  usePathname: () => '/ko/finance/expenses', useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ appUser: { uid: 'u1' }, currentViewBranchId: null }) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock('@/lib/v2/realtime', () => ({ subscribeCompanyChanges: vi.fn(() => vi.fn()) }));

describe('경비 금액·페이지 정합성', () => {
  let restore: () => void;
  beforeEach(() => { restore = setAuthProviderForTest(fakeAuth().provider); });
  afterEach(() => { cleanup(); restore(); vi.unstubAllGlobals(); });

  it('201행을 모두 읽어 합계에 포함한다', async () => {
    const data = expenseRecords();
    data['expense-claims'] = data['expense-claims'].slice(0, 1);
    data['expense-lines'] = Array.from({ length: 201 }, (_, index) => ({
      id: `eeeeeeee-eeee-4eee-8eee-${String(index + 1).padStart(12, '0')}`,
      expense_claim_id: ids.claim, line_no: index + 1, amount_krw: '1', tax_amount_krw: '0',
    }));
    const fetchMock = resourceFetch(data);
    vi.stubGlobal('fetch', fetchMock);
    render(<ExpenseCalendarTab />);
    expect(await screen.findByText('월 경비 금액 합계: 201 원')).toBeTruthy();
    const requests = fetchMock.mock.calls.filter(([url]) => String(url).includes('/r/expense-lines?'));
    expect(requests).toHaveLength(2);
    expect(new URL(String(requests[1][0]), 'https://test.local').searchParams.get('offset')).toBe('200');
  });

  it('경비 행이 없는 청구를 0원으로 채우지 않는다', async () => {
    const data = expenseRecords();
    data['expense-lines'] = [];
    vi.stubGlobal('fetch', resourceFetch(data));
    render(<ExpenseCalendarTab />);
    expect(await screen.findByText('EXP-2026-001')).toBeTruthy();
    expect(screen.getByText('월 경비 금액 합계: 금액 미제공 내역이 있습니다.')).toBeTruthy();
    expect(screen.queryByText('월 경비 금액 합계: 0 원')).toBeNull();
    expect(screen.getAllByText('금액 미제공').length).toBeGreaterThan(0);
  });

  it.each([null, '', ' ', '1.5', 'not-money', 9007199254740992])('유효하지 않은 원 문자열 %s는 합계를 막는다', async amount => {
    const data = expenseRecords();
    data['expense-lines'][0].amount_krw = amount;
    vi.stubGlobal('fetch', resourceFetch(data));
    render(<ExpenseCalendarTab />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('월 경비 금액 합계:', { exact: false })).toBeNull();
    expect(screen.queryByText('EXP-2026-001')).toBeNull();
  });

  it('두 번째 페이지 실패는 부분 합계를 표시하지 않는다', async () => {
    const data = expenseRecords();
    data['expense-lines'] = Array.from({ length: 200 }, (_, index) => ({
      id: `eeeeeeee-eeee-4eee-8eee-${String(index + 1).padStart(12, '0')}`,
      expense_claim_id: ids.claim, line_no: index + 1, amount_krw: '1', tax_amount_krw: '0',
    }));
    const fetchMock = resourceFetch(data);
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((input, init) => String(input).includes('/r/expense-lines?') && String(input).includes('offset=200')
      ? Promise.resolve(jsonResponse({ error: { code: 'FAILED' } }, 503)) : original(input, init));
    vi.stubGlobal('fetch', fetchMock);
    render(<ExpenseCalendarTab />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByText('월 경비 금액 합계: 200 원')).toBeNull();
  });
});
