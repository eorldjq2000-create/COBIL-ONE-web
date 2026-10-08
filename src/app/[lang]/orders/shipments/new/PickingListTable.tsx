"use client";

import React from "react";
import { Navigation, MapPin } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { DEFAULT_BIN } from "@/hooks/shipmentInstructLines";

interface PickingItem {
  item_key: string;
  item_name: string;
  remaining: number;
  qty: number;
  bin_location_code: string;
  match?: 'EXACT' | 'AMBIGUOUS' | 'NOT_FOUND';
}

interface PickingListTableProps {
  pickingList: PickingItem[];
  onQtyChange: (itemKey: string, n: number) => void;
}

export default function PickingListTable({ pickingList, onQtyChange }: PickingListTableProps) {
  const { t } = useLanguage();

  return (
    <div className="border-t border-slate-100 dark:border-slate-800 pt-6">
      <div className="flex justify-between items-center mb-4">
        <div className="flex items-center space-x-2">
          <Navigation className="w-5 h-5 text-indigo-500 animate-bounce" />
          <h3 className="text-lg font-bold">{t('최적 동선 스마트 피킹 가이드 (Bin Sort)')}</h3>
        </div>
        <span className="text-xs text-indigo-500 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/20 border border-indigo-100 dark:border-indigo-900/50 px-2.5 py-1 rounded-full font-semibold">
          {t('자재 창고 왕복 방지 동선 정렬 완료')}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[600px] text-left text-sm text-slate-600 dark:text-slate-300">
          <thead>
            <tr className="border-b border-slate-100 dark:border-slate-800 text-slate-400 dark:text-slate-500 font-semibold">
              <th className="py-2.5">{t('피킹 순번')}</th>
              <th className="py-2.5">{t('자재 품목명')}</th>
              <th className="py-2.5">{t('남은 수량')}</th>
              <th className="py-2.5">{t('지시 수량')}</th>
              <th className="py-2.5">{t('적치 위치 (Bin Location)')}</th>
            </tr>
          </thead>
          <tbody>
            {pickingList.map((item, idx) => (
              <tr
                key={item.item_key}
                className="border-b border-slate-50 dark:border-slate-800/40 hover:bg-slate-50/50 dark:hover:bg-slate-800/20 transition-colors"
              >
                <td className="py-3 font-mono font-bold text-slate-400">{idx + 1}</td>
                <td className="py-3 font-semibold text-slate-700 dark:text-slate-200">{item.item_name}</td>
                <td className="py-3 font-bold text-slate-800 dark:text-white font-mono">
                  {item.remaining}
                  {t('개')}
                </td>
                <td className="py-3">
                  <input
                    type="number"
                    min={0}
                    max={item.remaining}
                    step={1}
                    value={item.qty}
                    onChange={(e) => onQtyChange(item.item_key, e.target.valueAsNumber)}
                    aria-label={t('지시 수량')}
                    className="w-24 border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-lg px-2 py-1 text-sm font-mono"
                  />
                </td>

                <td className="py-3 font-mono text-indigo-500 dark:text-indigo-400">
                  <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                    <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                    <span>
                      {!item.bin_location_code || item.bin_location_code === DEFAULT_BIN
                        ? t('위치 미지정')
                        : item.bin_location_code}
                    </span>
                    {item.match === 'AMBIGUOUS' && (
                      <span className="text-[11px] font-sans px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
                        {t('같은 이름 품목 여러 개')}
                      </span>
                    )}
                    {item.match === 'NOT_FOUND' && (
                      <span className="text-[11px] font-sans px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800">
                        {t('창고에 없음')}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pickingList.length === 0 && (
        <div className="text-center py-16 text-slate-400">
          {t('출고 대기 품목이 없습니다. 상단에서 수주서를 선택해 주세요.')}
        </div>
      )}
    </div>
  );
}
