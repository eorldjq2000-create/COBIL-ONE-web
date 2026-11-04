'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { UnconfirmedPayrollItem } from '@/lib/hr/withholding/types';
import { formatWon } from './formatters';

interface UnconfirmedWarningProps {
  unconfirmedList: UnconfirmedPayrollItem[];
}

export default function UnconfirmedWarning({ unconfirmedList }: UnconfirmedWarningProps) {
  const { t } = useLanguage();
  const [expanded, setExpanded] = useState(false);

  if (!unconfirmedList || unconfirmedList.length === 0) return null;

  return (
    <div className="mb-4 p-4 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="font-bold text-amber-700 text-sm">⚠</span>
          <span className="font-semibold">
            {t('지급 확정되지 않은 급여가 존재합니다.')} ({unconfirmedList.length}{t('건')})
          </span>
          <span className="text-amber-700">
            {t('미확정 급여는 집계에서 제외되며, 모두 확정된 후에만 신고 자료를 최종 확정할 수 있습니다.')}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="text-amber-800 underline font-medium hover:text-amber-900 ml-2"
        >
          {expanded ? t('목록 닫기') : t('미확정 목록 보기')}
        </button>
      </div>

      {expanded && (
        <div className="mt-3 pt-3 border-t border-amber-200">
          <div className="max-h-40 overflow-y-auto divide-y divide-amber-100 bg-white/70 rounded p-2 border border-amber-200">
            {unconfirmedList.map((item) => (
              <div key={item.id} className="py-1.5 flex justify-between items-center text-xs">
                <div>
                  <span className="font-medium text-slate-800 mr-2">{item.employee_name}</span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-100 text-amber-800 font-semibold">{item.status}</span>
                </div>
                <div className="font-mono text-slate-700">{formatWon(item.gross_amount)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
