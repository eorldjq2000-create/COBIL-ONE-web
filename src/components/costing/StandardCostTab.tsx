'use client';

import React, { useState } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useV2List } from '@/hooks/v2/useV2List';

interface ItemRow {
  id?: string;
  sku: string;
  name: string;
  base_uom_id?: string;
  tracking_type?: string;
}

export function StandardCostTab() {
  const { t } = useLanguage();
  const { data: rawItems, loading } = useV2List<ItemRow>('items');
  const items = (rawItems || []) as ItemRow[];
  const [recalculating, setRecalculating] = useState(false);

  const handleRecalculate = () => {
    setRecalculating(true);
    try {
      toast.info(t('표준원가 재계산은 v2 자원 보강 후 지원될 예정입니다. (준비 중)'));
    } finally {
      setRecalculating(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-sm text-slate-500">{t('데이터를 불러오는 중입니다...')}</div>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{t('제품별 표준원가 목록')}</h2>
          <p className="text-xs text-slate-500">
            {t('BOM 및 라우팅을 기반으로 산출된 제품 표준원가입니다.')}
          </p>
        </div>

        <button
          type="button"
          onClick={handleRecalculate}
          disabled={recalculating}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {recalculating ? t('계산 중...') : t('다시 계산')}
        </button>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
        ℹ️ {t('표준원가 세부 구성(재료비·노무비·간접비) 산출은 v2 자원 보강 후 지원될 예정입니다. (준비 중)')}
      </div>

      <div className="overflow-x-auto rounded-xl border bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-slate-50 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-400">
            <tr>
              <th className="px-4 py-3">{t('제품명')}</th>
              <th className="px-4 py-3">{t('품목코드')}</th>
              <th className="px-4 py-3 text-right">{t('재료비')}</th>
              <th className="px-4 py-3 text-right">{t('노무비')}</th>
              <th className="px-4 py-3 text-right">{t('간접비')}</th>
              <th className="px-4 py-3 text-right">{t('표준원가')}</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-sm text-slate-500">
                  {t('등록된 품목 데이터가 없습니다.')}
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id ?? item.sku} className="border-b dark:border-slate-800">
                  <td className="px-4 py-3 font-medium">{item.name}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">{item.sku}</td>
                  <td className="px-4 py-3 text-right text-xs text-slate-400">{t('준비 중')}</td>
                  <td className="px-4 py-3 text-right text-xs text-slate-400">{t('준비 중')}</td>
                  <td className="px-4 py-3 text-right text-xs text-slate-400">{t('준비 중')}</td>
                  <td className="px-4 py-3 text-right text-xs text-slate-400">{t('준비 중')}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
