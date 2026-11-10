import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setAuthProviderForTest } from '@/lib/v2/auth';
import { fakeAuth } from '@/lib/v2/__tests__/fixtures';
import { resourceFetch } from '@/hooks/inventory/__tests__/v2Fixtures';
import { expenseRecords } from './expenseFixtures';
import { FinanceClientWrapper } from '@/app/[lang]/finance/components/FinanceClientWrapper';
import { ExpenseRiskCard } from '@/app/[lang]/finance/components/ExpenseRiskCard';
import { NetIncomeCard } from '@/app/[lang]/finance/components/NetIncomeCard';

const route = vi.hoisted(() => ({
  params: new URLSearchParams('month=2026-11&tab=dashboard'),
  push: vi.fn(),
  replace: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useSearchParams: () => route.params,
  usePathname: () => '/ko/finance',
  useRouter: () => ({ push: route.push, replace: route.replace }),
  useParams: () => ({ lang: 'ko' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    appUser: { uid: 'u1', company_code: 'COMP_A', role: 'ADMIN' },
    currentViewBranchId: null,
  }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key: string) => {
      const dict: Record<string, string> = {
        'fin.statusHealthy': '양호 (Stable)',
        'fin.statusWarning': '주의 (Warning)',
        'fin.statusCritical': '위험 (Critical)',
        'fin.financialHealthStatus': '재무 건전성 평가',
        'fin.fixedExpenseRatio': '고정비 비중',
        'fin.totalMonthlyExpense': '이번 달 총 발생 지출',
        'fin.totalExpenseSummary': '통합 지출 요약 & 리스크 관리',
        'fin.fixedExpenses': '이번 달 확정 지출',
        '원': '원',
        '금액 미제공': '금액 미제공',
        '준비 중': '준비 중',
      };
      return dict[key] ?? key;
    },
    formatCurrency: (amount: unknown) => `${amount} 원`,
  }),
}));

vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => ({ isDemoMode: false }),
}));

vi.mock('@/contexts/GuideTourContext', () => ({
  useGuideTour: () => ({ startTour: vi.fn(), openManual: vi.fn() }),
}));

vi.mock('@/hooks/useFinanceDashboard', () => ({
  useFinanceDashboard: () => ({
    marginData: [],
    expectedReceivables: 1000,
    netIncome: 2000,
    netIncomeGrowthRate: 10,
    loading: false,
  }),
}));

vi.mock('@/lib/v2/realtime', () => ({
  subscribeCompanyChanges: vi.fn(() => vi.fn()),
}));

// 합계 통합 경로는 유지하고, 다음 시험까지 이어지는 비동기 차트 로딩만 격리한다.
vi.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  LineChart: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Line: () => null,
  Tooltip: () => null,
}));

describe('재무 대시보드 경비 합계 v2', () => {
  let restore: () => void;
  beforeEach(() => {
    restore = setAuthProviderForTest(fakeAuth().provider);
    route.push.mockReset();
    route.replace.mockReset();
  });
  afterEach(() => {
    cleanup();
    restore();
    vi.unstubAllGlobals();
  });

  it('경비 두 건 5000, 3000에 대해 합계 8,000을 표시하고 이어붙인 문자열을 표시하지 않는다', async () => {
    const data = expenseRecords();
    data['expense-lines'][0].amount_krw = '5000';
    data['expense-lines'][1].amount_krw = '3000';
    vi.stubGlobal('fetch', resourceFetch(data));

    const started = performance.now();
    render(<FinanceClientWrapper />);
    const rendered = performance.now();

    const totals = await screen.findAllByText('8,000 원', {}, { timeout: 10000 });
    if (process.env.CX_FLAKY_PROFILE) console.info(`CX_PROFILE finance sum render=${(rendered - started).toFixed(1)}ms wait=${(performance.now() - rendered).toFixed(1)}ms`);
    expect(totals.length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/05000/)).toBeNull();
    expect(screen.queryByText(/50003000/)).toBeNull();

    const pendingMatches = screen.getAllByText('준비 중');
    expect(pendingMatches.length).toBeGreaterThanOrEqual(2);
  });

  it('경비 한 건이 null이면 합계에 금액 미제공을 표시하고 숫자를 표시하지 않는다', async () => {
    const data = expenseRecords();
    data['expense-lines'] = [data['expense-lines'][0]];
    data['expense-lines'][0].amount_krw = '5000';
    vi.stubGlobal('fetch', resourceFetch(data));

    const started = performance.now();
    render(<FinanceClientWrapper />);
    const rendered = performance.now();

    const unprovided = await screen.findAllByText('금액 미제공', {}, { timeout: 10000 });
    if (process.env.CX_FLAKY_PROFILE) console.info(`CX_PROFILE finance null render=${(rendered - started).toFixed(1)}ms wait=${(performance.now() - rendered).toFixed(1)}ms`);
    expect(unprovided.length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('8,000 원')).toBeNull();
    expect(screen.queryByText('5,000 원')).toBeNull();
  });

  it('ExpenseRiskCard와 NetIncomeCard는 fixedExpense가 null이면 준비 중을 표시한다', () => {
    const { unmount } = render(<ExpenseRiskCard totalExpense="8000" fixedExpense={null} />);
    expect(screen.queryByText('0%')).toBeNull();
    expect(screen.queryByText('0.0%')).toBeNull();
    expect(screen.queryByText('양호 (Stable)')).toBeNull();
    expect(screen.getAllByText('준비 중').length).toBeGreaterThanOrEqual(2);
    unmount();

    render(<NetIncomeCard netIncome={2000} netIncomeGrowthRate={10} expectedReceivables={1000} fixedExpense={null} />);
    expect(screen.getByText('준비 중')).toBeTruthy();
  });

  it('ExpenseRiskCard에 고정비와 총경비가 모두 있으면 BigInt로 비율과 건전성을 계산한다', () => {
    render(<ExpenseRiskCard totalExpense="10000" fixedExpense="2500" />);
    expect(screen.getByText('25.0%')).toBeTruthy();
    expect(screen.getByText('양호 (Stable)')).toBeTruthy();
  });
});
