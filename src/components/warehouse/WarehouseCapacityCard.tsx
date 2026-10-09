'use client';

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiFetch } from '@/lib/apiClient';
import BranchMultiSelect from '@/components/common/BranchMultiSelect';
import { Layers, AlertTriangle } from 'lucide-react';

interface WarehouseSummaryItem {
  id: string;
  name: string;
  branch_uid: string | null;
  capacity: number | null;
  usedPallets: number;
  missingCount: number;
}

interface CapacityApiResponse {
  success: boolean;
  warehouses: WarehouseSummaryItem[];
  total: {
    capacity: number | null;
    usedPallets: number;
    missingCount: number;
  };
}

export default function WarehouseCapacityCard() {
  const { t } = useLanguage();
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);
  const [data, setData] = useState<CapacityApiResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const query = selectedBranches.length > 0 ? `?branches=${selectedBranches.join(',')}` : '';
        const res = await apiFetch(`/api/warehouse/capacity${query}`);
        if (res.ok) {
          const resData: CapacityApiResponse = await res.json();
          if (active) setData(resData);
        }
      } catch (err) {
        console.error('[WarehouseCapacityCard] fetch failed:', err);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedBranches]);

  if (loading && !data) {
    return (
      <div className="p-5 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-sm animate-pulse h-36" />
    );
  }

  const warehouses = data?.warehouses || [];
  const total = data?.total || { capacity: null, usedPallets: 0, missingCount: 0 };
  const hasTotalCap = total.capacity !== null && total.capacity > 0;
  const totalPercent = hasTotalCap ? Math.round((total.usedPallets / total.capacity!) * 100) : 0;
  const isTotalOver = hasTotalCap && total.usedPallets > total.capacity!;
  const fmt = (n: number) => new Intl.NumberFormat('ko-KR').format(n);

  return (
    <div className="p-5 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-sm space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-100 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h3 className="text-sm font-bold text-neutral-800 dark:text-neutral-100">
            {t('warehouse.capacity.title') || '창고 용량(파렛트)'}
          </h3>
          {hasTotalCap && (
            <span
              className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                isTotalOver
                  ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                  : totalPercent >= 90
                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                  : 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300'
              }`}
            >
              {t('전체') || '전체'}: {fmt(total.usedPallets)} / {fmt(total.capacity!)} ({totalPercent}%)
            </span>
          )}
        </div>
        <BranchMultiSelect value={selectedBranches} onChange={setSelectedBranches} />
      </div>

      {/* Missing units per pallet info notice */}
      {total.missingCount > 0 && (
        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/40 text-xs text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            {(
              t('warehouse.capacity.missing') ||
              '팔레트당 수량 미입력 품목 {n}개 — 엑셀 가져오기 \'팔레트적재수량\' 열로 입력'
            ).replace('{n}', String(total.missingCount))}
          </span>
        </div>
      )}

      {/* Warehouses list */}
      <div className="space-y-3">
        {warehouses.length === 0 ? (
          <p className="text-xs text-neutral-400 dark:text-neutral-500 py-2">
            {t('조회된 창고가 없습니다.') || '조회된 창고가 없습니다.'}
          </p>
        ) : (
          warehouses.map((wh) => {
            const hasCap = wh.capacity !== null && wh.capacity > 0;
            const percent = hasCap ? Math.round((wh.usedPallets / wh.capacity!) * 100) : 0;
            const isOver = hasCap && wh.usedPallets > wh.capacity!;
            const barWidth = hasCap ? Math.min(100, percent) : 0;

            return (
              <div key={wh.id} className="space-y-1.5 p-3 rounded-xl bg-neutral-50/70 dark:bg-neutral-800/40 border border-neutral-100 dark:border-neutral-800">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">{wh.name}</span>
                    {wh.branch_uid && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                        {wh.branch_uid}
                      </span>
                    )}
                    {isOver && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400">
                        {t('warehouse.capacity.over') || '용량 초과'}
                      </span>
                    )}
                  </div>
                  <div className="text-neutral-600 dark:text-neutral-400">
                    {hasCap ? (
                      <span className={isOver ? 'text-red-600 dark:text-red-400 font-bold' : ''}>
                        {fmt(wh.usedPallets)} / {fmt(wh.capacity!)} {t('파렛트') || '파렛트'} ({percent}%)
                      </span>
                    ) : (
                      <span>{fmt(wh.usedPallets)} {t('파렛트') || '파렛트'} ({t('미설정') || '미설정'})</span>
                    )}
                  </div>
                </div>

                {hasCap && (
                  <div className="w-full h-2 rounded-full bg-neutral-200 dark:bg-neutral-700 overflow-hidden">
                    <div
                      style={{ width: `${barWidth}%` }}
                      className={`h-full transition-all duration-300 rounded-full ${
                        isOver
                          ? 'bg-red-500'
                          : percent >= 90
                          ? 'bg-amber-500'
                          : 'bg-blue-600'
                      }`}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
