'use client';

import { useLanguage } from '@/contexts/LanguageContext';
import { useExpenseDashboard } from '@/hooks/useExpenseDashboard';
import ExpenseCalendarGrid from './ExpenseCalendarGrid';
import ExpenseCategoryPieChart from './ExpenseCategoryPieChart';
import ExpenseCardRecords from '@/app/[lang]/finance/expenses/ExpenseCardRecords';
import { formatExpenseKrw } from '@/app/[lang]/finance/expenses/expenseV2.schemas';

export default function ExpenseCalendarTab() {
  const { t } = useLanguage();
  const dashboard = useExpenseDashboard();
  return <div className="space-y-6">
    <div className="flex flex-wrap gap-4 items-center justify-between">
      <h2 className="text-xl font-bold">{t('경비 캘린더')}</h2>
      <label className="flex items-center gap-2">{t('조회 월')}
        <input type="month" aria-label={t('조회 월')} value={dashboard.filterMonth}
          min="0001-01" max="9999-12" onChange={event => dashboard.setFilterMonth(event.target.value)}
          className="min-h-[44px] border rounded-lg px-3" />
      </label>
      <button type="button" disabled className="min-h-[44px] border rounded-lg px-4 opacity-60">
        {t('지출 등록 준비 중')}</button>
    </div>
    <p>{t('준비 중: 경비 제목·메모·고정/변동 분류·지점별 집계와 수동 등록·삭제를 지원하는 자원이 필요합니다.')}</p>
    {dashboard.realtimeError && <p role="alert">{t('실시간 연결 실패: 새로고침하여 확인하세요.')}</p>}
    {dashboard.loading ? <p role="status">{t('불러오는 중...')}</p>
      : dashboard.error ? <div role="alert">
        <p>{t('경비 정보를 불러오지 못했습니다.')}</p>
        <button type="button" onClick={() => void dashboard.loadExpenses()} className="min-h-[44px] border px-3 rounded-lg">
          {t('다시 시도')}</button>
      </div> : <>
        <p className="text-lg font-bold">{t('월 경비 금액 합계')}: {dashboard.summary.grandTotal === null
          ? t('금액 미제공 내역이 있습니다.') : `${formatExpenseKrw(dashboard.summary.grandTotal)} ${t('원')}`}</p>
        <ExpenseCalendarGrid expenses={dashboard.expenses} filterMonth={dashboard.filterMonth} />
        <ExpenseCategoryPieChart expenses={dashboard.expenses} />
        <ExpenseCardRecords cards={dashboard.cards} transactions={dashboard.transactions} cardClaims={dashboard.cardClaims} />
      </>}
  </div>;
}
