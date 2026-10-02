import { Filter } from 'lucide-react';
import type { JournalEntry } from './types';
import { JournalConfirmButtons } from './JournalConfirmButtons';
import { JournalReverseButton } from './JournalReverseButton';

interface JournalEntriesTableProps {
  entries: JournalEntry[];
  isLoading: boolean;
  highlightedId: string | null;
  t: (key: string) => string;
  onConfirm?: (id: string) => Promise<void> | void;
  onReject?: (id: string, reason: string) => Promise<void> | void;
  onReverse?: (id: string, reason: string) => Promise<void> | void;
}

export function JournalEntriesTable({
  entries,
  isLoading,
  highlightedId,
  t,
  onConfirm,
  onReject,
  onReverse,
}: JournalEntriesTableProps) {
  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-sm border border-gray-200 dark:border-neutral-800 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-gray-700 uppercase bg-gray-50 dark:bg-neutral-800 dark:text-gray-300 border-b border-gray-200 dark:border-neutral-800">
            <tr>
              <th className="px-6 py-4 font-semibold">{t('일자')}</th>
              <th className="px-6 py-4 font-semibold">{t('상태')}</th>
              <th className="px-6 py-4 font-semibold">{t('유형')}</th>
              <th className="px-6 py-4 font-semibold">{t('적요 (거래내용)')}</th>
              <th className="px-6 py-4 font-semibold text-right">{t('금액')}</th>
              <th className="px-6 py-4 font-semibold">{t('거래처/프로젝트')}</th>
              <th className="px-6 py-4 font-semibold text-center">{t('작성자')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-neutral-800">
            {isLoading ? (
              <LoadingRow t={t} />
            ) : entries.length === 0 ? (
              <EmptyRow t={t} />
            ) : (
              entries.map((entry) => (
                <JournalEntryRow
                  key={entry.id}
                  entry={entry}
                  isHighlighted={highlightedId === entry.id}
                  t={t}
                  onConfirm={onConfirm}
                  onReject={onReject}
                  onReverse={onReverse}
                />
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LoadingRow({ t }: { t: (key: string) => string }) {
  return (
    <tr>
      <td colSpan={7} className="px-6 py-8 text-center text-gray-500">
        {t('데이터를 불러오는 중입니다...')}
      </td>
    </tr>
  );
}

function EmptyRow({ t }: { t: (key: string) => string }) {
  return (
    <tr>
      <td colSpan={7} className="px-6 py-12 text-center">
        <Filter className="w-8 h-8 text-gray-300 mx-auto mb-3" />
        <p className="text-gray-500">{t('해당 조건에 맞는 전표가 없습니다.')}</p>
      </td>
    </tr>
  );
}

function JournalEntryRow({
  entry,
  isHighlighted,
  t,
  onConfirm,
  onReject,
  onReverse,
}: {
  entry: JournalEntry;
  isHighlighted: boolean;
  t: (key: string) => string;
  onConfirm?: (id: string) => Promise<void> | void;
  onReject?: (id: string, reason: string) => Promise<void> | void;
  onReverse?: (id: string, reason: string) => Promise<void> | void;
}) {
  const display = getDisplayType(entry);
  const statusBadge = getStatusBadge(entry.status, t);

  return (
    <tr
      id={`journal-row-${entry.id}`}
      className={`transition-all duration-500 ${
        isHighlighted
          ? 'bg-amber-100/80 dark:bg-amber-900/40 ring-2 ring-amber-500 font-bold scale-[1.01] shadow-md'
          : 'hover:bg-gray-50 dark:hover:bg-neutral-800/50'
      }`}
    >
      <td className="px-6 py-4 whitespace-nowrap text-gray-600 dark:text-gray-400">{entry.date}</td>
      <td className="px-6 py-4 whitespace-nowrap">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className={`px-2.5 py-1 text-xs font-medium rounded-full ${statusBadge.className}`}>
            {statusBadge.label}
          </span>
          {entry.reversed_by && (
            <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
              {t('역분개됨')}
            </span>
          )}
          {entry.reverse_of && (
            <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400">
              {t('역분개 전표')}
            </span>
          )}
          {onConfirm && onReject && (
            <JournalConfirmButtons entry={entry} onConfirm={onConfirm} onReject={onReject} />
          )}
          {onReverse && (
            <JournalReverseButton entry={entry} onReverse={onReverse} />
          )}
        </div>
      </td>
      <td className="px-6 py-4 whitespace-nowrap">
        <span className={`px-2.5 py-1 text-xs font-medium rounded-full ${display.color}`}>
          {display.name}
        </span>
      </td>
      <td className="px-6 py-4 font-medium text-gray-900 dark:text-white max-w-[200px] truncate" title={entry.description}>
        {entry.description}
      </td>
      <td className="px-6 py-4 text-right font-bold text-gray-900 dark:text-white">
        {(entry.total_amount || 0).toLocaleString()}
      </td>
      <td className="px-6 py-4 text-gray-600 dark:text-gray-400 text-xs">
        {entry.client_name && <div>{entry.client_name}</div>}
        {entry.project_name && <div className="text-gray-400">[{entry.project_name}]</div>}
      </td>
      <td className="px-6 py-4 text-center text-gray-500 text-xs">{entry.creator_name || '시스템'}</td>
    </tr>
  );
}

function getStatusBadge(status?: string, t?: (k: string) => string) {
  const tr = t || ((k: string) => k);
  if (status === 'POSTED') {
    return {
      label: tr('확정'),
      className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
    };
  }
  if (status === 'REJECTED') {
    return {
      label: tr('반려'),
      className: 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400',
    };
  }
  return {
    label: tr('승인 대기'),
    className: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
  };
}

function getDisplayType(entry: JournalEntry) {
  const paymentLine =
    entry.type === 'MANUAL' && entry.lines?.length === 2
      ? entry.lines.find((line) => line.account_code?.startsWith('10'))
      : undefined;
  if (paymentLine?.credit && paymentLine.credit > 0)
    return { name: '출금', color: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400' };
  if (paymentLine?.debit && paymentLine.debit > 0)
    return { name: '입금', color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400' };
  return { name: '대체', color: 'bg-gray-100 text-gray-800 dark:bg-neutral-800 dark:text-gray-300' };
}
