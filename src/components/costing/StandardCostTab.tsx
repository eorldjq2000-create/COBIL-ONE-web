'use client';

import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import type { StandardCostItem } from '@/lib/costing/types';
import { StandardCostRow } from './StandardCostRow';

export function StandardCostTab() {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [items, setItems] = useState<StandardCostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [recalculating, setRecalculating] = useState(false);

  const fetchItems = async () => {
    try {
      const res = await apiFetch('/api/costing/standard');
      if (!res.ok) throw new Error('조회 실패');
      const data = await res.json();
      setItems(data.items || []);
    } catch {
      toast.error(t('표준원가 목록을 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
  }, [apiFetch]);

  const handleRecalculate = async () => {
    setRecalculating(true);
    try {
      const res = await apiFetch('/api/costing/standard/recalc', { method: 'POST' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '재계산 실패');
      }
      const data = await res.json();
      setItems(data.items || []);
      toast.success(t('표준원가 재계산이 완료되었습니다.'));
    } catch {
      toast.error(t('표준원가 재계산 중 오류가 발생했습니다.'));
    } finally {
      setRecalculating(false);
    }
  };

  const missingTotal = items.reduce((sum, item) => sum + item.missing_price_count, 0);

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

      {missingTotal > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          ⚠️ {t('표준단가가 등록되지 않아 최근 단가 또는 0원으로 산출된 품목이 있습니다.')}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-slate-50 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-400">
            <tr>
              <th className="px-4 py-3">{t('제품명')}</th>
              <th className="px-4 py-3 text-right">{t('재료비')}</th>
              <th className="px-4 py-3 text-right">{t('노무비')}</th>
              <th className="px-4 py-3 text-right">{t('간접비')}</th>
              <th className="px-4 py-3 text-right">{t('표준원가')}</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-sm text-slate-500">
                  {t('등록된 표준원가 데이터가 없습니다. [다시 계산]을 클릭하세요.')}
                </td>
              </tr>
            ) : (
              items.map((item) => <StandardCostRow key={item.id || item.item_name} item={item} />)
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
