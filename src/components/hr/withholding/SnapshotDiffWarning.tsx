'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { WithholdingDiff } from '@/lib/hr/withholding/types';
import { formatSignedWon } from './formatters';

interface SnapshotDiffWarningProps {
  diff: WithholdingDiff | null;
}

export default function SnapshotDiffWarning({ diff }: SnapshotDiffWarningProps) {
  const { t } = useLanguage();

  if (!diff || !diff.has_diff) return null;

  return (
    <div className="mb-4 p-4 rounded-lg border border-rose-300 bg-rose-50 text-rose-900 text-xs">
      <div className="flex items-center gap-2 mb-1.5 font-bold text-rose-800">
        <span className="text-sm">🚨</span>
        <span>{t('확정본과 실시간 급여 데이터 간 차이가 감지되었습니다.')}</span>
      </div>
      <p className="text-rose-700 mb-2">
        {t('신고 자료 확정 이후 급여 수정 또는 변동이 발생했습니다. 관할 세무서 수정신고 또는 재검토가 필요합니다.')}
      </p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-white/70 p-2.5 rounded border border-rose-200">
        <div>
          <span className="text-slate-500 block">{t('인원 변동')}</span>
          <span className="font-bold text-slate-800">
            {diff.diff_people > 0 ? `+${diff.diff_people}` : diff.diff_people} {t('명')}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">{t('총지급액 차이')}</span>
          <span className="font-bold text-rose-700 font-mono">
            {formatSignedWon(diff.diff_total_paid)}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">{t('소득세 차이')}</span>
          <span className="font-bold text-rose-700 font-mono">
            {formatSignedWon(diff.diff_income_tax)}
          </span>
        </div>
        <div>
          <span className="text-slate-500 block">{t('지방소득세 차이')}</span>
          <span className="font-bold text-rose-700 font-mono">
            {formatSignedWon(diff.diff_local_tax)}
          </span>
        </div>
      </div>
    </div>
  );
}
