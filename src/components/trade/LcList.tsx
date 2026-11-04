import React from 'react';
import type { LcRow } from './lcForm.logic';
import { amountText, filterLcRows, partialShipmentLabel } from './lcRequests';
import { tradeErrorText } from './tradeDocList.logic';

export interface LcListProps {
  t: (k: string) => string;
  canEdit: boolean;
  status: 'loading' | 'ready' | 'error' | 'closed';
  errorCode?: string;
  rows: LcRow[];
  keyword: string;
  notice: string | null;
  busy: boolean;
  docsHref: string;
  onKeyword: (kw: string) => void;
  onReload: () => void;
  onNew: () => void;
  onEdit: (row: LcRow) => void;
  onDelete: (row: LcRow) => void;
}

const btn = 'min-h-[44px] min-w-[44px] px-3 py-2 rounded-md text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500';

export default function LcList(props: LcListProps) {
  const { t, canEdit, status, errorCode, rows, keyword, notice, busy, docsHref } = props;

  if (status === 'closed') {
    return (
      <div className="p-6 max-w-xl mx-auto my-8 bg-white dark:bg-neutral-950 border border-gray-200 dark:border-neutral-800 rounded-lg shadow-sm text-center">
        <p className="text-gray-700 dark:text-neutral-300 text-base">{t('무역 서류 인식은 준비 중입니다.')}</p>
      </div>
    );
  }

  const shown = filterLcRows(rows, keyword);

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3">
        <div>
          <a href={docsHref} className="text-sm text-blue-600 hover:underline">{t('무역 서류')}</a>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-neutral-100">{t('신용장 관리')}</h1>
        </div>
        <div className="flex items-center gap-2">
          {canEdit && (
            <button type="button" onClick={props.onNew} className={`${btn} bg-blue-600 text-white hover:bg-blue-700`}>
              {t('신용장 등록')}
            </button>
          )}
          <button type="button" onClick={props.onReload} className={`${btn} border border-gray-300 text-gray-700 dark:text-neutral-300 hover:bg-gray-50`}>
            {t('새로고침')}
          </button>
        </div>
      </div>

      {notice && <div role="status" className="p-3 bg-blue-50 border border-blue-200 rounded text-sm text-blue-800">{notice}</div>}

      <input type="text" value={keyword} onChange={e => props.onKeyword(e.target.value)}
        placeholder={t('신용장 번호·의뢰인·수익자·은행')} aria-label={t('검색')}
        className="min-h-[44px] w-full sm:w-80 px-3 py-1.5 border border-gray-300 rounded-md text-sm" />

      {status === 'loading' && <p className="text-sm text-gray-500 dark:text-neutral-400 py-6 text-center">{t('불러오는 중...')}</p>}
      {status === 'error' && (
        <div className="p-3 bg-red-50 border border-red-200 rounded text-sm text-red-700">{tradeErrorText(errorCode, t)}</div>
      )}
      {status === 'ready' && shown.length === 0 && (
        <p className="text-sm text-gray-500 dark:text-neutral-400 py-6 text-center">{t('등록된 신용장이 없습니다')}</p>
      )}

      {status === 'ready' && shown.length > 0 && (
        <div className="overflow-x-auto border border-gray-200 dark:border-neutral-800 rounded-lg">
          <table className="min-w-full text-sm">
            <thead className="bg-gray-50 text-left text-gray-600 dark:text-neutral-400">
              <tr>
                <th className="px-3 py-2">{t('신용장 번호')}</th>
                <th className="px-3 py-2">{t('개설 의뢰인')}</th>
                <th className="px-3 py-2">{t('수익자')}</th>
                <th className="px-3 py-2">{t('선적항')}</th>
                <th className="px-3 py-2">{t('선적 기한')}</th>
                <th className="px-3 py-2">{t('유효 기한')}</th>
                <th className="px-3 py-2 text-right">{t('금액')}</th>
                <th className="px-3 py-2">{t('분할 선적')}</th>
                {canEdit && <th className="px-3 py-2"><span className="sr-only">{t('관리')}</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {shown.map(row => (
                <tr key={row.id} className="hover:bg-gray-50">
                  <td className="px-3 py-2 font-medium text-gray-900 dark:text-neutral-100">{row.lc_number}</td>
                  <td className="px-3 py-2">{row.applicant}</td>
                  <td className="px-3 py-2">{row.beneficiary}</td>
                  <td className="px-3 py-2">{row.port_of_loading.name}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{row.latest_shipment_date}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{row.expiry_date}</td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">{amountText(row)}</td>
                  <td className="px-3 py-2">{partialShipmentLabel(row.partial_shipment, t)}</td>
                  {canEdit && (
                    <td className="px-3 py-2 whitespace-nowrap text-right">
                      <button type="button" disabled={busy} onClick={() => props.onEdit(row)}
                        className={`${btn} text-blue-700 hover:bg-blue-50 disabled:opacity-50`}>
                        {t('수정')}
                      </button>
                      <button type="button" disabled={busy} onClick={() => props.onDelete(row)}
                        className={`${btn} text-red-700 hover:bg-red-50 disabled:opacity-50`}>
                        {t('삭제')}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
