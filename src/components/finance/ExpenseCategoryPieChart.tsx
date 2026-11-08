'use client';

import type { ExpenseItem } from '@/hooks/useExpenseDashboard';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatExpenseKrw, sumExpenseKrw } from '@/app/[lang]/finance/expenses/expenseV2.schemas';

interface ExpenseCategoryPieChartProps { expenses: ExpenseItem[] }

export default function ExpenseCategoryPieChart({ expenses }: ExpenseCategoryPieChartProps) {
  const { t } = useLanguage();
  const complete = expenses.every(expense => expense.amount !== null);
  const total = complete ? sumExpenseKrw(expenses.map(expense => expense.amount!)) : null;
  return <section className="border rounded-2xl p-5 space-y-3">
    <h3 className="font-bold">{t('지출 카테고리 비율')}</h3>
    <p>{t('준비 중: 경비 자원에 고정/변동 분류가 필요합니다.')}</p>
    <p>{t('조회된 경비 합계')}: {total === null ? t('금액 미제공')
      : `${formatExpenseKrw(total)} ${t('원')}`}</p>
  </section>;
}
