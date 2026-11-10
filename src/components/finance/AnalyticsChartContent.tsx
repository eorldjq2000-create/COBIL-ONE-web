"use client";

import React, { useEffect, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useApiClient } from '@/lib/apiClient';
import { toast } from 'sonner';
import { PieChart, TrendingUp, AlertTriangle } from 'lucide-react';

export default function AnalyticsChartContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    async function fetchABCData() {
      try {
        const headers: Record<string, string> = {};
        if (appUser?.company_code) headers['x-company-id'] = appUser.company_code;
        const res = await apiFetch('/api/v2/analytics/abc', { headers });
        const result = await res.json();
        
        // Safe Fallback 응답 구조 적용
        if (!res.ok) {
          setError(true);
          toast.error(result.error || t('분석 데이터 수집 중 오류가 발생했습니다.'));
          setData(result.data || result.items || []);
        } else {
          const raw = result.data || result.items || [];
          const normalized = raw.map((item: any) => ({
            itemId: item.product_id || item.itemId || item.id,
            itemName: item.product_name || item.itemName || item.name || '',
            totalQty: Number(item.totalQty || item.total_qty || 0),
            totalValue: Number(item.sales_amount || item.totalValue || item.total_value || 0),
            cumulativeValuePct: item.cumulative_sales_ratio ?? item.cumulativeValuePct ?? 0,
            grade: item.abc_class || item.grade || 'C',
          }));
          setData(normalized);
        }
      } catch (e) {
        console.error(e);
        setError(true);
        toast.error(t('서버 통신에 실패했습니다.'));
      } finally {
        setLoading(false);
      }
    }

    fetchABCData();
  }, [t, appUser?.company_code, apiFetch]);

  if (loading) return null;

  if (error && data.length === 0) {
    return (
      <div className="p-6 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-2xl flex items-center gap-3 text-rose-600 dark:text-rose-400 text-sm">
        <AlertTriangle className="w-5 h-5 shrink-0" />
        <span>{t('자재 분석 데이터를 불러오는 도중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.')}</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-slate-800 dark:text-white flex items-center gap-2">
          <PieChart className="w-5 h-5 text-indigo-500" />
          {t('ABC 자재 금액 비중 등급 산출 (Pareto 80/20)')}
        </h3>
        <span className="text-xs text-slate-400">{t('누적 매출/사용 금액 기준')}</span>
      </div>

      <div className="bg-white dark:bg-neutral-800 rounded-2xl border border-slate-200 dark:border-neutral-700 overflow-hidden shadow-sm">
        <div className="overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="bg-slate-100 dark:bg-neutral-900/50 text-slate-600 dark:text-neutral-400 border-b border-slate-200 dark:border-neutral-700">
            <tr>
              <th className="p-3.5">{t('자재명')}</th>
              <th className="p-3.5">{t('총 사용 수량')}</th>
              <th className="p-3.5">{t('누적 금액')}</th>
              <th className="p-3.5">{t('누적 비중')}</th>
              <th className="p-3.5">{t('ABC 등급')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-neutral-700">
            {data.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-slate-400">{t('집계된 자재 데이터가 없습니다.')}</td>
              </tr>
            ) : (
              data.map((item) => (
                <tr key={item.itemId} className="hover:bg-slate-50 dark:hover:bg-neutral-750">
                  <td className="p-3.5 font-medium text-slate-800 dark:text-white">{item.itemName}</td>
                  <td className="p-3.5 text-slate-600 dark:text-neutral-400">{item.totalQty.toLocaleString()}{t('개')}</td>
                  <td className="p-3.5 font-semibold text-slate-800 dark:text-white">{item.totalValue.toLocaleString()}{t('원')}</td>
                  <td className="p-3.5 text-slate-500">{item.cumulativeValuePct}%</td>
                  <td className="p-3.5">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                      item.grade === 'A' ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300' :
                      item.grade === 'B' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' :
                      'bg-slate-100 text-slate-600 dark:bg-neutral-800 dark:text-neutral-400'
                    }`}>
                      {item.grade} {t('등급')}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table></div>
      </div>
    </div>
  );
}
