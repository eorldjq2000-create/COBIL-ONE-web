import React from 'react';
import { resultLabel, lcCountsText } from './tradeDetailRequests';
import { detailErrorText } from './tradeDocDetail.logic';

export interface LcCheckTableProps {
  t: (k: string) => string;
  state: {
    status: 'idle' | 'loading' | 'ready' | 'error';
    items: Array<{ rule: string; docValue: string; lcValue: string; result: 'MATCH' | 'CANDIDATE' | 'UNVERIFIABLE'; note: string }>;
    counts: { match: number; candidate: number; unverifiable: number };
    usesUnconfirmed: boolean; errorCode?: string;
  };
  lcNumber: string;
  otherDocs: Array<{ id: string; docType: string; status: string; keyValue: string }>;
  withOthers: boolean; onWithOthers: (b: boolean) => void;
  presentationDate: string; onPresentationDate: (s: string) => void;
  presentationError: boolean; canSave: boolean; onRun: () => void; onSave: () => void;
}

export default function LcCheckTable(props: LcCheckTableProps) {
  const {
    t, state, lcNumber, otherDocs, withOthers, onWithOthers,
    presentationDate, onPresentationDate, presentationError, canSave, onRun, onSave,
  } = props;
  const confirmedCount = otherDocs.filter((d) => d.status === 'CONFIRMED').length;

  return (
    <div className="mt-8 p-4 bg-white dark:bg-neutral-950 border border-neutral-200 rounded-xl shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-neutral-900">{t('신용장 대조')}</h3>
            <span className="text-xs px-2.5 py-0.5 rounded font-mono font-semibold bg-neutral-100 text-neutral-700">
              {lcNumber}
            </span>
          </div>
          <p className="text-xs text-neutral-500 mt-1">{t('신용장 조건과 서류 추출 값의 일치 여부를 대조합니다.')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button" disabled={state.status === 'loading'} onClick={onRun}
            className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-900 text-white rounded text-xs font-semibold disabled:opacity-50 min-h-[44px]"
          >
            {t('다시 대조')}
          </button>
          {canSave && (
            <button
              type="button" disabled={state.status === 'loading'} onClick={onSave}
              className="px-3 py-1.5 bg-primary-600 hover:bg-primary-700 text-white rounded text-xs font-semibold disabled:opacity-50 min-h-[44px]"
            >
              {t('대조 결과 저장')}
            </button>
          )}
        </div>
      </div>

      {/* 필터 및 제시일 입력 */}
      <div className="flex flex-wrap items-center gap-4 py-3 border-b border-neutral-100 text-xs">
        <label className="flex items-center gap-1.5 cursor-pointer min-h-[44px]">
          <input
            type="checkbox" checked={withOthers} onChange={(e) => onWithOthers(e.target.checked)}
            className="rounded border-neutral-300 text-primary-600"
          />
          <span className="text-neutral-700">{t('같은 신용장 서류 함께')} ({confirmedCount})</span>
        </label>

        <div className="flex items-center gap-2">
          <label htmlFor="presentation-date-input" className="text-neutral-600 font-medium">{t('제시일')}</label>
          <input
            id="presentation-date-input" type="text" inputMode="numeric" placeholder="YYYY-MM-DD"
            value={presentationDate} onChange={(e) => onPresentationDate(e.target.value)}
            className={`border rounded px-2 py-1 text-xs font-mono w-32 min-h-[44px] ${presentationError ? 'border-red-500 bg-red-50' : 'border-neutral-300'}`}
          />
        </div>
        {presentationError && <span className="text-xs text-red-500">{t('제시일 형식이 올바르지 않습니다')}</span>}
      </div>

      {state.status === 'error' && (
        <div className="mt-3 p-3 bg-red-50 border border-red-200 text-red-700 rounded text-xs">
          {detailErrorText(state.errorCode, t)}
        </div>
      )}

      {state.status === 'ready' && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-neutral-800">{lcCountsText(state.counts, t)}</span>
          {state.usesUnconfirmed && (
            <span className="text-amber-600 font-medium bg-amber-50 px-2 py-0.5 rounded">
              {t('확정 전 값으로 계산했습니다')}
            </span>
          )}
        </div>
      )}

      {state.status === 'loading' && (
        <div className="mt-4 space-y-2 animate-pulse">
          <div className="h-8 bg-neutral-100 rounded" />
          <div className="h-8 bg-neutral-100 rounded" />
        </div>
      )}

      {state.status === 'ready' && (
        <div className="mt-4">
          <div className="hidden sm:block overflow-x-auto border rounded-lg">
            <table className="min-w-full divide-y divide-neutral-200 text-xs">
              <thead className="bg-neutral-50 text-neutral-700 font-semibold">
                <tr>
                  <th className="px-3 py-2 text-left">{t('규칙')}</th>
                  <th className="px-3 py-2 text-left">{t('서류 값')}</th>
                  <th className="px-3 py-2 text-left">{t('신용장 값')}</th>
                  <th className="px-3 py-2 text-center">{t('결과')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 bg-white dark:bg-neutral-950">
                {state.items.map((it, idx) => (
                  <tr key={idx} className="hover:bg-neutral-50">
                    <td className="px-3 py-2.5 font-medium text-neutral-800">{it.rule}</td>
                    <td className="px-3 py-2.5 font-mono text-neutral-600">{it.docValue}</td>
                    <td className="px-3 py-2.5 font-mono text-neutral-600">{it.lcValue}</td>
                    <td className="px-3 py-2.5 text-center">
                      <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${
                        it.result === 'MATCH' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                        it.result === 'CANDIDATE' ? 'bg-amber-50 text-amber-700 border border-amber-200' :
                        'bg-neutral-100 text-neutral-600 border border-neutral-200'
                      }`}>
                        {resultLabel(it.result, t)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="sm:hidden space-y-2">
            {state.items.map((it, idx) => (
              <div key={idx} className="p-3 border rounded-lg bg-white dark:bg-neutral-950 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-800">{it.rule}</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                    it.result === 'MATCH' ? 'bg-emerald-50 text-emerald-700' :
                    it.result === 'CANDIDATE' ? 'bg-amber-50 text-amber-700' : 'bg-neutral-100 text-neutral-600'
                  }`}>
                    {resultLabel(it.result, t)}
                  </span>
                </div>
                <div className="text-neutral-500 flex justify-between">
                  <span>{t('서류')}:</span> <span className="font-mono text-neutral-800">{it.docValue}</span>
                </div>
                <div className="text-neutral-500 flex justify-between">
                  <span>{t('신용장')}:</span> <span className="font-mono text-neutral-800">{it.lcValue}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
