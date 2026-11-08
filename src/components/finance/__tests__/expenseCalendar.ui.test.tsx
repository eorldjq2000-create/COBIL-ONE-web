import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth, jsonResponse } from '@/lib/v2/__tests__/fixtures';
import { subscribeCompanyChanges } from '@/lib/v2/realtime';
import { ids, resourceFetch } from '@/hooks/inventory/__tests__/v2Fixtures';
import { expenseRecords } from './expenseFixtures';
import ExpenseCalendarTab from '../ExpenseCalendarTab';

const route = vi.hoisted(() => ({ params: new URLSearchParams('month=2026-11&tab=expenses'), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useSearchParams: () => route.params,
  usePathname: () => '/ko/finance/expenses', useRouter: () => ({ push: route.push }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ appUser: { uid: 'u1' }, currentViewBranchId: null }) }));
vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (key: string) => key }) }));
vi.mock('@/lib/v2/realtime', () => ({ subscribeCompanyChanges: vi.fn(() => vi.fn()) }));

describe('경비 캘린더 v2', () => {
  let restore: () => void;
  beforeEach(() => { restore = setAuthProviderForTest(fakeAuth().provider); route.push.mockReset(); });
  afterEach(() => { cleanup(); restore(); vi.unstubAllGlobals(); });

  it('원 문자열 금액을 정확히 합산하며 지어낸 분류와 카드 비밀 열을 표시하지 않는다', async () => {
    const fetchMock = resourceFetch(expenseRecords());
    const original = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input, init) => {
      const response = await original(input, init);
      const body = await response.json();
      if (String(input).includes('/r/expense-claims?')) Object.assign(body.rows[0], {
        title: '가짜 제목', category: 'FIXED', memo: '가짜 메모', amount: 1, branch: '가짜 지점',
      });
      if (String(input).includes('/r/corporate-cards?')) Object.assign(body.rows[0], {
        masked_card_no: '4111-1234-5678-9012', card_token: 'SECRET_CARD_TOKEN',
      });
      return jsonResponse(body);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<ExpenseCalendarTab />);
    expect(await screen.findByText('EXP-2026-001')).toBeTruthy();
    expect(screen.getByText('EXP-2026-002')).toBeTruthy();
    expect(screen.getByText('월 경비 금액 합계: 9,007,199,254,741,000 원')).toBeTruthy();
    const firstDay = screen.getByRole('region', { name: '2026-11-01' });
    expect(within(firstDay).getAllByText('9,007,199,254,740,993 원')).toHaveLength(2);
    expect(screen.getByText('실제 가맹점')).toBeTruthy();
    expect(screen.queryByText('다음 달 가맹점')).toBeNull();
    expect(screen.getByText('조회 월 카드 청구 금액: 3 원')).toBeTruthy();
    expect(screen.getByText('준비 중: 경비 자원에 고정/변동 분류가 필요합니다.')).toBeTruthy();
    for (const hidden of ['가짜 제목', '가짜 메모', '가짜 지점', '4111-1234-5678-9012', 'SECRET_CARD_TOKEN']) {
      expect(screen.queryByText(hidden, { exact: false })).toBeNull();
    }
    const add = screen.getByRole('button', { name: '지출 등록 준비 중' }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.click(add);
    fireEvent.click(screen.getByText('EXP-2026-001'));
    expect(fetchMock.mock.calls.every(([, init]) => init?.method === 'GET')).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('월 선택이 다른 URL 인수를 보존하며 실시간 expense_line 키로 금액을 다시 읽는다', async () => {
    const data = expenseRecords();
    const fetchMock = resourceFetch(data);
    vi.stubGlobal('fetch', fetchMock);
    render(<ExpenseCalendarTab />);
    await screen.findByText('EXP-2026-001');
    fireEvent.change(screen.getByLabelText('조회 월'), { target: { value: '2026-12' } });
    expect(route.push).toHaveBeenCalledWith('/ko/finance/expenses?month=2026-12&tab=expenses');
    const call = vi.mocked(subscribeCompanyChanges).mock.calls.at(-1)!;
    data['expense-lines'][0].amount_krw = '10';
    await act(async () => { call[1]({ resource_type: 'expense_line' } as Parameters<typeof call[1]>[0]); });
    expect(await screen.findByText('월 경비 금액 합계: 17 원')).toBeTruthy();
    expect(call[0]).toBe(ids.company);
  });
});
