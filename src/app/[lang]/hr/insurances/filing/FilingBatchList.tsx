'use client';

import React, { useMemo } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toKstDateString } from '@/lib/kst';
import {
  type FilingBatchItem,
  type FilingBatchFilter,
  batchDisplayNo,
  filterBatches,
} from './filingBatch.logic';

interface FilingBatchListProps {
  items: FilingBatchItem[];
  truncated: boolean;
  loading: boolean;
  error: string | null;
  filter: FilingBatchFilter;
  onFilterChange: (filter: FilingBatchFilter) => void;
  onRetry: () => void;
  onSelectBatch?: (batchId: string) => void;
}

export default function FilingBatchList({
  items,
  truncated,
  loading,
  error,
  filter,
  onFilterChange,
  onRetry,
  onSelectBatch,
}: FilingBatchListProps) {
  const { t } = useLanguage();
  const displayItems = useMemo(() => filterBatches(items, filter), [items, filter]);

  const kindLabels: Record<string, string> = {
    ACQ: t('취득'),
    LOSE: t('상실'),
    WAGE_TOTAL: t('보수총액'),
    DAILY_WORK: t('근로내용확인(일용)'),
    WITHHOLDING_STATEMENT: t('근로소득 지급명세서'),
  };
  const agencyLabels: Record<string, string> = {
    COMWEL: t('근로복지공단'),
    NPS: t('국민연금'),
    NHIS: t('건강보험'),
    NTS: t('국세청'),
  };
  const renderKind = (k: string) => kindLabels[k] || k;
  const renderAgency = (a: string) => agencyLabels[a] || a;

  const renderStatus = (s: string) => {
    const meta: Record<string, { cls: string; text: string }> = {
      DRAFT: { cls: 'bg-yellow-500/10 text-yellow-600 border-yellow-500/20', text: t('작성중') },
      GENERATED: { cls: 'bg-blue-500/10 text-blue-500 border-blue-500/20', text: t('파일 만듦') },
      FILED: { cls: 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20', text: t('신고 완료') },
    };
    const { cls, text } = meta[s] || { cls: 'bg-neutral-500/10 text-neutral-500 border-neutral-500/20', text: t('폐기') };
    return <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${cls}`}>{text}</span>;
  };

  const filterBtnCls = (active: boolean) =>
    `min-h-[44px] px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors ${
      active
        ? 'bg-blue-600 text-white shadow-sm'
        : 'bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50'
    }`;

  return (
    <div className="space-y-3 pt-2">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-neutral-200 dark:border-neutral-800 pb-2">
        <button type="button" onClick={() => onFilterChange('IN_PROGRESS')} className={filterBtnCls(filter === 'IN_PROGRESS')}>
          {t('진행 중')}
        </button>
        <button type="button" onClick={() => onFilterChange('FILED')} className={filterBtnCls(filter === 'FILED')}>
          {t('신고 완료')}
        </button>
        <button type="button" onClick={() => onFilterChange('DISCARDED')} className={filterBtnCls(filter === 'DISCARDED')}>
          {t('폐기')}
        </button>
      </div>

      {loading && (
        <div className="space-y-2 py-3">
          {[1, 2, 3].map((k) => (
            <div key={k} className="h-10 bg-neutral-100 dark:bg-neutral-800/60 animate-pulse rounded-xl" />
          ))}
        </div>
      )}

      {error && !loading && (
        <div
          className={[
            'flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl text-xs',
            'bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900',
            'text-rose-700 dark:text-rose-300',
          ].join(' ')}
        >
          <span>{t('목록을 불러오지 못했습니다')}</span>
          <button
            type="button"
            onClick={onRetry}
            className={[
              'min-h-[44px] px-3 py-1.5 font-bold rounded-lg transition-colors',
              'bg-white dark:bg-neutral-900 border border-rose-300 dark:border-rose-800',
              'hover:bg-rose-100 dark:hover:bg-rose-900/40',
            ].join(' ')}
          >
            {t('다시 시도')}
          </button>
        </div>
      )}

      {!loading && !error && displayItems.length === 0 && (
        <div className="py-6 text-center text-xs text-neutral-400">
          {t('아직 신고 묶음이 없습니다')}
        </div>
      )}

      {!loading && !error && displayItems.length > 0 && (
        <>
          <div className="hidden sm:block overflow-x-auto rounded-xl border border-neutral-200 dark:border-neutral-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 dark:bg-neutral-900/50 text-neutral-400 border-b border-neutral-200 dark:border-neutral-800 font-medium">
                <tr>
                  <th className="p-3 font-semibold">{t('묶음 번호')}</th>
                  <th className="p-3 font-semibold">{t('종류')}</th>
                  <th className="p-3 font-semibold">{t('기관')}</th>
                  <th className="p-3 font-semibold">{t('기간')}</th>
                  <th className="p-3 font-semibold text-right">{t('인원')}</th>
                  <th className="p-3 font-semibold text-right">{t('오류')}</th>
                  <th className="p-3 font-semibold text-center">{t('상태')}</th>
                  <th className="p-3 font-semibold">{t('만든 날')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {displayItems.map((b) => (
                  <tr
                    key={b.id}
                    onClick={() => onSelectBatch?.(b.id)}
                    className="cursor-pointer hover:bg-neutral-50/80 dark:hover:bg-neutral-800/80 transition-colors"
                  >
                    <td className="p-3 font-mono font-bold text-neutral-800 dark:text-neutral-200">{batchDisplayNo(b)}</td>
                    <td className="p-3">{renderKind(String(b.kind))}</td>
                    <td className="p-3">{renderAgency(String(b.agency))}</td>
                    <td className="p-3 text-neutral-500">{b.period || '—'}</td>
                    <td className="p-3 text-right font-medium">{b.row_count}</td>
                    <td className="p-3 text-right font-medium">
                      {b.error_count > 0 ? <span className="text-rose-500 font-bold">{b.error_count}</span> : '0'}
                    </td>
                    <td className="p-3 text-center">{renderStatus(String(b.status))}</td>
                    <td className="p-3 text-neutral-500">{toKstDateString(new Date(b.created_at))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="sm:hidden space-y-2.5">
            {displayItems.map((b) => (
              <div
                key={b.id}
                onClick={() => onSelectBatch?.(b.id)}
                className={[
                  'p-3.5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800',
                  'rounded-xl space-y-2 cursor-pointer hover:border-neutral-300 dark:hover:border-neutral-700 transition-colors',
                ].join(' ')}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-neutral-800 dark:text-neutral-200">{batchDisplayNo(b)}</span>
                  {renderStatus(String(b.status))}
                </div>
                <div className="text-xs text-neutral-600 dark:text-neutral-400 flex flex-wrap gap-x-3 gap-y-1">
                  <span>{renderKind(String(b.kind))}</span>
                  <span>{renderAgency(String(b.agency))}</span>
                  <span className="text-neutral-400">{b.period || '—'}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-neutral-500 pt-1 border-t border-neutral-100 dark:border-neutral-800">
                  <span>{t('인원')}: {b.row_count} / {t('오류')}: {b.error_count}</span>
                  <span>{toKstDateString(new Date(b.created_at))}</span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {truncated && (
        <p className="text-[11px] text-neutral-400 text-center pt-1">{t('최근 50개만 보입니다')}</p>
      )}
    </div>
  );
}
