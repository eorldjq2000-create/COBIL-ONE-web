'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Activity, AlertCircle } from 'lucide-react';

interface EquipmentItem {
  id: string;
  name?: string;
  equipment_name?: string;
}

export default function OeeRecordPanel({ equipments }: { equipments: EquipmentItem[] }) {
  const { t } = useLanguage();

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm space-y-4 dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex items-center gap-2 border-b border-gray-100 pb-3 dark:border-neutral-800">
        <Activity className="h-5 w-5 text-indigo-500" />
        <h3 className="text-base font-bold text-gray-900 dark:text-neutral-100">{t('설비 OEE 종합 효율')}</h3>
        <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400">
          {t('v2 준비 중')}
        </span>
      </div>

      <div className="rounded-lg border border-indigo-100 bg-indigo-50/50 p-4 text-xs text-indigo-800 dark:border-indigo-900/40 dark:bg-indigo-950/20 dark:text-indigo-300">
        <div className="flex items-center gap-2 font-semibold">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{t('OEE(설비종합효율) 집계 기능 준비 중')}</span>
        </div>
        <p className="mt-1 text-slate-600 dark:text-slate-400">
          {t('v2 표준화 규격에 따라 설비 가용률·성능·품질 종합 OEE 분석 지표는 차기 oee-records 자원 배포 시 연결됩니다.')}
        </p>
      </div>

      <div className="text-xs text-slate-500">
        {t('연동 대상 설비 수')}: <span className="font-semibold text-slate-800 dark:text-slate-200">{equipments.length}</span>{t('대')}
      </div>
    </div>
  );
}
