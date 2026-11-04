import React from 'react';
import {
  TradeAccessView, TradeTab, ListRow, TRADE_TABS, tabLabel, filterRowsByKeyword,
  docTypeLabel, statusLabel, uncertainText, lcSummaryText, rowDate, tradeErrorText,
} from './tradeDocList.logic';
import { allowedDocTypes, canResumeRead } from './tradeUpload.logic';

export interface TradeDocListProps {
  t: (k: string) => string;
  access: TradeAccessView;
  state: {
    rows: ListRow[]; status: 'loading' | 'ready' | 'error' | 'closed'; errorCode?: string;
    tab: TradeTab; lcId: string | null; lcs: { id: string; lcNumber: string }[];
    nextCursor: string | null; loadingMore: boolean;
  };
  keyword: string;
  onKeyword: (kw: string) => void;
  onTab: (tab: TradeTab) => void;
  onLc: (lcId: string | null) => void;
  onLoadMore: () => void;
  onReload: () => void;
  onOpenUpload: () => void;
  onResume: (id: string) => void;
  hrefOf: (id: string) => string;
}

export default function TradeDocList(props: TradeDocListProps) {
  const { t, access, state, keyword, onKeyword, onTab, onLc, onLoadMore, onReload, onOpenUpload, onResume, hrefOf } = props;

  if (state.status === 'closed') {
    return (
      <div className="p-6 max-w-xl mx-auto my-8 bg-white dark:bg-neutral-950 border border-gray-200 dark:border-neutral-800 rounded-lg shadow-sm text-center">
        <p className="text-gray-700 dark:text-neutral-300 text-base">{t('무역 서류 인식은 준비 중입니다.')}</p>
      </div>
    );
  }

  const canUpload = allowedDocTypes(access).length > 0;
  const displayRows = filterRowsByKeyword(state.rows, keyword);

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-neutral-100">{t('무역 서류')}</h1>
        <div className="flex items-center gap-2">
          {canUpload && (
            <button type="button" onClick={onOpenUpload}
              className="min-h-[44px] min-w-[44px] px-4 py-2 bg-blue-600 text-white rounded-md font-medium hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500">
              {t('서류 올리기')}
            </button>
          )}
          <button type="button" onClick={onReload}
            className="min-h-[44px] min-w-[44px] px-3 py-2 border border-gray-300 rounded-md text-gray-700 dark:text-neutral-300 hover:bg-gray-50 focus:outline-none">
            {t('새로고침')}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1">
          {TRADE_TABS.map(tab => (
            <button key={tab} type="button" onClick={() => onTab(tab)} aria-pressed={state.tab === tab}
              className={`min-h-[44px] px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                state.tab === tab ? 'bg-blue-100 text-blue-800' : 'text-gray-600 dark:text-neutral-400 hover:bg-gray-100'
              }`}>
              {tabLabel(tab, t)}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {access.v && state.lcs.length > 0 && (
            <select aria-label={t('신용장')} value={state.lcId || ''} onChange={e => onLc(e.target.value || null)}
              className="min-h-[44px] px-3 py-1.5 border border-gray-300 rounded-md text-sm bg-white dark:bg-neutral-950">
              <option value="">{t('신용장 전체')}</option>
              {state.lcs.map(lc => <option key={lc.id} value={lc.id}>{lc.lcNumber}</option>)}
            </select>
          )}
          <input type="text" placeholder={t('B/L·송장 번호')} value={keyword} onChange={e => onKeyword(e.target.value)}
            className="min-h-[44px] px-3 py-1.5 border border-gray-300 rounded-md text-sm focus:ring-blue-500 focus:border-blue-500" />
        </div>
      </div>

      {state.status === 'error' && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-md text-red-700 flex items-center justify-between">
          <span>{tradeErrorText(state.errorCode, t)}</span>
          <button type="button" onClick={onReload} className="min-h-[44px] px-3 py-1 text-sm bg-red-100 rounded hover:bg-red-200">
            {t('다시 시도')}
          </button>
        </div>
      )}

      {state.status === 'loading' && (
        <div className="space-y-2 py-4">
          <div className="h-10 bg-gray-200 animate-pulse rounded" />
          <div className="h-10 bg-gray-200 animate-pulse rounded" />
          <div className="h-10 bg-gray-200 animate-pulse rounded" />
        </div>
      )}

      {state.status === 'ready' && displayRows.length === 0 && (
        <div className="p-8 text-center border-2 border-dashed border-gray-200 dark:border-neutral-800 rounded-lg space-y-3">
          <p className="text-gray-500 dark:text-neutral-400">{t('B/L·상업송장·포장명세서를 올리면 칸을 채우고 신용장과 대조합니다.')}</p>
          {canUpload && (
            <button type="button" onClick={onOpenUpload} className="min-h-[44px] px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700">
              {t('서류 올리기')}
            </button>
          )}
        </div>
      )}

      {state.status === 'ready' && displayRows.length > 0 && (
        <>
          <div className="hidden sm:block overflow-x-auto border border-gray-200 dark:border-neutral-800 rounded-lg">
            <table className="min-w-full divide-y divide-gray-200 text-sm">
              <thead className="bg-gray-50 text-gray-500 dark:text-neutral-400 text-left">
                <tr>
                  <th className="p-3">{t('종류')}</th>
                  <th className="p-3">{t('번호')}</th>
                  <th className="p-3">{t('상태')}</th>
                  <th className="p-3">{t('확인 필요')}</th>
                  {access.v && <th className="p-3">{t('신용장')}</th>}
                  <th className="p-3">{t('올린 날')}</th>
                  <th className="p-3 text-right">{t('작업')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 bg-white dark:bg-neutral-950">
                {displayRows.map(row => (
                  <tr key={row.id} className="hover:bg-gray-50">
                    <td className="p-3"><a href={hrefOf(row.id)} className="block">{docTypeLabel(row.doc_type, t)}</a></td>
                    <td className="p-3 font-medium text-blue-600"><a href={hrefOf(row.id)} className="block">{row.key_value || '—'}</a></td>
                    <td className="p-3">
                      <span className="inline-block px-2 py-0.5 rounded text-xs font-semibold bg-gray-100 text-gray-800 dark:text-neutral-200">
                        {statusLabel(row.status, t)}
                      </span>
                    </td>
                    <td className="p-3">{uncertainText(row, t)}</td>
                    {access.v && <td className="p-3">{lcSummaryText(row, state.lcs, t)}</td>}
                    <td className="p-3 text-gray-500 dark:text-neutral-400">{rowDate(row.created_at)}</td>
                    <td className="p-3 text-right">
                      {canResumeRead(row, access) && (
                        <button type="button" onClick={() => onResume(row.id)}
                          className="min-h-[44px] px-3 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 rounded text-xs font-medium hover:bg-blue-100">
                          {t('읽기 재개')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="sm:hidden space-y-3">
            {displayRows.map(row => (
              <div key={row.id} className="border border-gray-200 dark:border-neutral-800 rounded-lg p-4 bg-white dark:bg-neutral-950 space-y-2">
                <a href={hrefOf(row.id)} className="block space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-gray-900 dark:text-neutral-100">{row.key_value || '—'}</span>
                    <span className="px-2 py-0.5 rounded text-xs font-semibold bg-gray-100 text-gray-800 dark:text-neutral-200">
                      {statusLabel(row.status, t)}
                    </span>
                  </div>
                  <div className="text-xs text-gray-500 dark:text-neutral-400 flex justify-between">
                    <span>{docTypeLabel(row.doc_type, t)}</span>
                    <span>{rowDate(row.created_at)}</span>
                  </div>
                  {access.v && row.lc_summary && (
                    <div className="text-xs text-gray-600 dark:text-neutral-400">{lcSummaryText(row, state.lcs, t)}</div>
                  )}
                </a>
                {canResumeRead(row, access) && (
                  <div className="pt-2 border-t flex justify-end">
                    <button type="button" onClick={() => onResume(row.id)}
                      className="min-h-[44px] px-3 py-1.5 bg-blue-50 text-blue-700 border border-blue-200 rounded text-xs font-medium hover:bg-blue-100">
                      {t('읽기 재개')}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {state.nextCursor !== null && (
        <div className="pt-4 text-center">
          <button type="button" onClick={onLoadMore} disabled={state.loadingMore}
            className="min-h-[44px] px-6 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 dark:text-neutral-300 hover:bg-gray-50 disabled:opacity-50">
            {state.loadingMore ? t('불러오는 중…') : t('더 보기')}
          </button>
        </div>
      )}
    </div>
  );
}
