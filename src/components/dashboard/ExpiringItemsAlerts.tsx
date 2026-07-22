"use client";

import Link from 'next/link';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import { Item, InventoryList } from '@/hooks/useMydbDashboard';
import { useLanguage } from '@/contexts/LanguageContext';

interface ExpiringItemsAlertsProps {
  expiringItems: Item[];
  lists: InventoryList[];
}

export default function ExpiringItemsAlerts({ expiringItems, lists }: ExpiringItemsAlertsProps) {
  const { t } = useLanguage();

  if (expiringItems.length === 0) {
    return (
      <section className="flex flex-col items-center justify-center p-8 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl h-full min-h-[220px]">
        <ShieldAlert className="w-12 h-12 text-neutral-300 dark:text-neutral-600 mb-3" />
        <h3 className="text-base font-bold text-neutral-600 dark:text-neutral-400">{t('alert.noExpiringRisk') || "유통기한 위험 없음"}</h3>
      </section>
    );
  }

  return (
    <section className="animate-in fade-in slide-in-from-bottom-4 duration-500 delay-100">
      <div className="bg-red-50/50 dark:bg-red-950/20 border border-red-200/60 dark:border-red-900/40 rounded-2xl p-6 shadow-sm relative overflow-hidden h-full">
        <div className="absolute top-0 left-0 w-1 h-full bg-red-500"></div>
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-red-100 dark:bg-red-900/50 rounded-full">
            <AlertTriangle className="w-6 h-6 text-red-600 dark:text-red-400" />
          </div>
          <h2 className="text-lg font-black text-red-800 dark:text-red-300">
            {t('alert.expiringTitle') || "유통기한 임박/만료"}
          </h2>
          <span className="ml-auto px-3 py-1 bg-red-600 text-white text-xs font-bold rounded-full shadow-sm">
            {t('tbl.totalTypes') || "총"} {expiringItems.length}{t('wh.unitCount') || "개"}
          </span>
        </div>
        <div className="flex flex-col gap-3 max-h-[380px] overflow-y-auto pr-2 custom-scrollbar">
          {expiringItems.map((item) => {
            const locationName = lists.find(l => l.list_id === item.list_id)?.list_name || "알 수 없는 창고"
            const diffDays = (item as any)._diffDays
            const isExpired = diffDays < 0
            const riskPercent = isExpired ? 100 : Math.max(0, Math.min(100, ((30 - diffDays) / 30) * 100))
            
            return (
              <Link
                key={item.item_id}
                href={`/warehouse/lists/${item.list_id}?item=${item.item_id}`}
                className="block bg-white dark:bg-neutral-900 p-4 rounded-xl border border-red-100 dark:border-red-900/20 hover:border-red-300 dark:hover:border-red-700 hover:shadow-md flex justify-between items-center shrink-0 transition-all cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <h3 className="font-bold text-neutral-850 dark:text-neutral-200 truncate text-base">{item.item_name}</h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1.5 flex items-center gap-2 truncate">
                    <span className="bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 px-2 py-0.5 rounded font-bold">
                      {locationName}
                    </span>
                    <span className="font-medium">{t('재고:')}{item.quantity}{item.unit}</span>
                  </p>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className={`text-base font-black ${isExpired ? 'text-red-600 dark:text-red-400' : 'text-yellow-600 dark:text-yellow-400'}`}>
                      {isExpired ? t('만료됨') : `D-${diffDays}`}
                    </span>
                    <span className="text-xs font-medium text-neutral-450">({item.expiration_date})</span>
                  </div>
                </div>
                
                {/* Circular Progress for Expiration */}
                <div className="shrink-0 relative w-14 h-14 ml-4 flex items-center justify-center">
                  <svg className="w-14 h-14 transform -rotate-90">
                    <circle className="text-neutral-200 dark:text-neutral-800" strokeWidth="4.5" stroke="currentColor" fill="transparent" r="24" cx="28" cy="28" />
                    <circle className={`${isExpired ? 'text-red-500 dark:text-red-400' : 'text-yellow-500 dark:text-yellow-455'} transition-all duration-1000`} strokeWidth="4.5" strokeDasharray={2 * Math.PI * 24} strokeDashoffset={2 * Math.PI * 24 - (riskPercent / 100) * (2 * Math.PI * 24)} strokeLinecap="round" stroke="currentColor" fill="transparent" r="24" cx="28" cy="28" />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    {isExpired ? (
                      <span className="text-[10px] font-black text-red-600 dark:text-red-400">{t('만료')}</span>
                    ) : (
                      <span className="text-[10px] font-black text-yellow-600 dark:text-yellow-400">{Math.round(riskPercent)}%</span>
                    )}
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
