'use client';

import type { ExpenseItem } from '@/hooks/useExpenseDashboard';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatExpenseKrw, sumExpenseKrw } from '@/app/[lang]/finance/expenses/expenseV2.schemas';

interface ExpenseCalendarGridProps {
  expenses: ExpenseItem[];
  filterMonth: string;
  onDeleteExpense?: (id: string) => void;
}

export default function ExpenseCalendarGrid({ expenses, filterMonth }: ExpenseCalendarGridProps) {
  const { t } = useLanguage();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(filterMonth) || Number(filterMonth.slice(0, 4)) < 1) {
    return <p role="alert">{t('조회 월을 선택하세요.')}</p>;
  }
  const [year, month] = filterMonth.split('-').map(Number);
  const start = new Date(0);
  start.setUTCFullYear(year, month - 1, 1);
  const end = new Date(0);
  end.setUTCFullYear(year, month, 0);
  const days: (number | null)[] = Array.from({ length: start.getUTCDay() }, () => null);
  for (let day = 1; day <= end.getUTCDate(); day++) days.push(day);
  while (days.length % 7 !== 0) days.push(null);

  return <div className="overflow-x-auto border rounded-2xl p-4">
    <div className="min-w-[700px]">
      <div className="grid grid-cols-7 text-center pb-3">
        {[t('일'), t('월'), t('화'), t('수'), t('목'), t('금'), t('토')].map(day => <div key={day}>{day}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day, index) => {
          if (day === null) return <div key={`empty-${index}`} className="border min-h-[110px]" />;
          const date = `${filterMonth}-${String(day).padStart(2, '0')}`;
          const rows = expenses.filter(expense => expense.date === date);
          const complete = rows.every(expense => expense.amount !== null);
          const total = complete ? sumExpenseKrw(rows.map(expense => expense.amount!)) : null;
          return <section key={day} aria-label={date} className="border min-h-[110px] p-2 space-y-2">
            <div>{day}</div>
            {rows.length > 0 && <p className="text-xs font-bold">{total === null ? t('금액 미제공')
              : `${formatExpenseKrw(total)} ${t('원')}`}</p>}
            <ul className="text-xs space-y-2">{rows.map(expense => <li key={expense.id}>
              <div>{expense.title}</div>
              <div>{expense.amount === null ? t('금액 미제공') : `${formatExpenseKrw(expense.amount)} ${t('원')}`}</div>
            </li>)}</ul>
          </section>;
        })}
      </div>
    </div>
  </div>;
}
