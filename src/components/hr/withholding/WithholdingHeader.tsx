'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

interface WithholdingHeaderProps {
  yearMonth: string;
  onMonthChange: (ym: string) => void;
  isConfirmed: boolean;
  hasUnconfirmedPayrolls: boolean;
  onFinalize: () => void;
  onExport: (format: 'xlsx' | 'csv') => void;
  loading: boolean;
  actionBusy: boolean;
}

export default function WithholdingHeader({
  yearMonth, onMonthChange, isConfirmed, hasUnconfirmedPayrolls, onFinalize, onExport, loading, actionBusy,
}: WithholdingHeaderProps) {
  const { t } = useLanguage();
  const unconfirmedTooltip = hasUnconfirmedPayrolls ? t('미확정 급여가 있어 확정할 수 없습니다.') : undefined;

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-200">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-bold text-slate-900">{t('원천세 신고 자료')}</h1>
          {isConfirmed ? (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
              {t('확정됨')}
            </span>
          ) : (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600">
              {t('미확정')}
            </span>
          )}
        </div>
        <p className="text-xs text-slate-500 mt-1">
          {t('국세청 원천징수이행상황신고서 기준 소득구분별 집계 및 엑셀 내보내기')}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5">
          <label className="text-xs font-medium text-slate-600">{t('귀속/지급월')}:</label>
          <input
            type="month"
            value={yearMonth}
            onChange={(e) => onMonthChange(e.target.value)}
            disabled={loading || actionBusy}
            className="border border-slate-300 rounded-md px-3 py-1.5 text-xs font-medium bg-white"
          />
        </div>

        {!isConfirmed && (
          <button
            type="button"
            onClick={onFinalize}
            disabled={hasUnconfirmedPayrolls || loading || actionBusy}
            title={unconfirmedTooltip}
            className={`px-3.5 py-1.5 rounded-md text-xs font-bold shadow-sm transition-colors ${
              hasUnconfirmedPayrolls || loading || actionBusy
                ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            {actionBusy ? t('처리 중...') : t('신고 자료 확정')}
          </button>
        )}

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onExport('xlsx')}
            disabled={loading || actionBusy}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-md text-xs font-semibold shadow-sm"
          >
            {t('엑셀 내보내기')}
          </button>
          <button
            type="button"
            onClick={() => onExport('csv')}
            disabled={loading || actionBusy}
            className="px-3 py-1.5 border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-md text-xs font-semibold"
          >
            {t('CSV')}
          </button>
        </div>
      </div>
    </div>
  );
}
