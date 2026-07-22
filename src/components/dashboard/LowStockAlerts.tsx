"use client";

import Link from 'next/link';
import { AlertTriangle, Package } from 'lucide-react';
import { Item, InventoryList } from '@/hooks/useMydbDashboard';
import { useLanguage } from '@/contexts/LanguageContext';

interface LowStockAlertsProps {
  lowStockItems: Item[];
  lists: InventoryList[];
}

export default function LowStockAlerts({ lowStockItems, lists }: LowStockAlertsProps) {
  const { t } = useLanguage();

  if (lowStockItems.length === 0) {
    return (
      <section className="flex flex-col items-center justify-center p-8 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl h-full min-h-[220px]">
        <Package className="w-12 h-12 text-neutral-300 dark:text-neutral-600 mb-3" />
        <h3 className="text-base font-bold text-neutral-600 dark:text-neutral-400">{t('alert.noLowStock') || "부족한 자재 없음"}</h3>
      </section>
    );
  }

  return (
    <section className="animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="bg-orange-50/50 dark:bg-orange-950/20 border border-orange-200/60 dark:border-orange-900/40 rounded-2xl p-6 shadow-sm relative overflow-hidden h-full">
        <div className="absolute top-0 left-0 w-1 h-full bg-orange-500"></div>
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-orange-100 dark:bg-orange-900/50 rounded-full">
            <AlertTriangle className="w-6 h-6 text-orange-600 dark:text-orange-400" />
          </div>
          <h2 className="text-lg font-black text-orange-800 dark:text-orange-300">
            {t('alert.lowStockTitle') || "재고 부족 알림"}
          </h2>
          <span className="ml-auto px-3 py-1 bg-orange-600 text-white text-xs font-bold rounded-full shadow-sm">
            {t('tbl.totalTypes') || "총"} {lowStockItems.length}{t('wh.unitCount') || "개"}
          </span>
        </div>
        
        <div className="flex flex-col gap-3 max-h-[380px] overflow-y-auto pr-2 custom-scrollbar">
          {lowStockItems.map((item) => {
            const locationName = lists.find(l => l.list_id === item.list_id)?.list_name || "알 수 없는 창고"
            // 안전재고 대비 현재 보유 비율 (분모: safety_stock)
            const percent = Math.min(100, Math.max(0, (item.quantity / (item.safety_stock || 1)) * 100))
            
            return (
              <Link
                key={item.item_id}
                href={`/warehouse/lists/${item.list_id}?item=${item.item_id}`}
                className="block bg-white dark:bg-neutral-900 p-4 rounded-xl border border-orange-100 dark:border-orange-900/20 hover:border-orange-300 dark:hover:border-orange-700 hover:shadow-md flex justify-between items-center shrink-0 transition-all cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold text-neutral-850 dark:text-neutral-200 truncate text-base">{item.item_name}</h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5 flex items-center gap-2 truncate">
                    <span className="bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400 px-2 py-0.5 rounded font-bold">
                      {locationName}
                    </span>
                    <span className="font-medium">{t('안전재고:')}{item.safety_stock}</span>
                  </p>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-base font-black text-orange-600 dark:text-orange-400">
                      {Math.max(0, item.safety_stock - item.quantity)}<span className="text-xs font-bold ml-0.5">{item.unit} {t('부족')}</span>
                    </span>
                    <span className="text-xs font-medium text-neutral-400 dark:text-neutral-500">{t('(현재')}{item.quantity}{item.unit})</span>
                  </div>
                </div>
                
                {/* Circular Progress */}
                <div className="shrink-0 relative w-14 h-14 ml-4 flex items-center justify-center">
                  <svg className="w-14 h-14 transform -rotate-90">
                    <circle className="text-neutral-200 dark:text-neutral-800" strokeWidth="4.5" stroke="currentColor" fill="transparent" r="24" cx="28" cy="28" />
                    <circle className="text-orange-500 dark:text-orange-400 transition-all duration-1000" strokeWidth="4.5" strokeDasharray={2 * Math.PI * 24} strokeDashoffset={2 * Math.PI * 24 - (percent / 100) * (2 * Math.PI * 24)} strokeLinecap="round" stroke="currentColor" fill="transparent" r="24" cx="28" cy="28" />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="text-[10px] font-black text-orange-600 dark:text-orange-400">{Math.round(percent)}%</span>
                  </div>
                </div>
              </Link>
            )
          })}
        </div>
      </div>
    </section>
  );
}
