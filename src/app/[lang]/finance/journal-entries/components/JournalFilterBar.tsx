import { ArrowDownUp, Calendar, Search } from 'lucide-react'
import type { JournalSortOrder } from './types'

interface JournalFilterBarProps {
  endDate: string
  isRecentWeek: boolean
  keyword: string
  monthInput: string
  onMonthChange: (value: string) => void
  onRecentWeekChange: (checked: boolean) => void
  onSetToday: () => void
  onSortOrderToggle: () => void
  onKeywordChange: (value: string) => void
  sortOrder: JournalSortOrder
  startDate: string
  t: (key: string) => string
  today: string
}

export function JournalFilterBar({ endDate, isRecentWeek, keyword, monthInput, onKeywordChange, onMonthChange, onRecentWeekChange, onSetToday, onSortOrderToggle, sortOrder, startDate, t, today }: JournalFilterBarProps) {
  return <div className="bg-white dark:bg-neutral-900 rounded-2xl p-4 mb-6 border border-gray-200 dark:border-neutral-800 shadow-sm flex flex-col lg:flex-row lg:items-center gap-4 justify-between"><div className="flex flex-wrap items-center gap-4"><div className="flex items-center gap-2"><Calendar className="w-4 h-4 text-gray-500" /><input type="month" value={monthInput} onChange={event => onMonthChange(event.target.value)} className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none" /></div><div className="flex items-center gap-3 border-l border-gray-200 dark:border-neutral-700 pl-4"><button onClick={onSetToday} className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${!isRecentWeek && !monthInput && startDate === today && endDate === today ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-800'}`}>{t('당일')}</button><label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer"><input type="checkbox" checked={isRecentWeek} onChange={event => onRecentWeekChange(event.target.checked)} className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer" />{t('최근 1주일')}</label></div></div><div className="flex items-center gap-3"><div className="relative"><Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" /><input type="text" placeholder={t('적요, 거래처, 작성자 검색...')} value={keyword} onChange={event => onKeywordChange(event.target.value)} className="pl-9 pr-4 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none w-64" /></div><button onClick={onSortOrderToggle} aria-label={t('정렬 변경')} className="p-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-800 flex items-center gap-2" title={t('정렬 변경 (최신순/과거순)')}><ArrowDownUp className="w-4 h-4" /><span className="text-sm font-medium">{sortOrder === 'desc' ? '최신순' : '과거순'}</span></button></div></div>
}
