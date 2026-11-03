"use client";

import React from 'react';
import { useLanguage } from "@/contexts/LanguageContext";

// Unpaid receivables Top 3 card of SalesDashboardFrame (moved verbatim).
interface SalesReceivablesTop3Props {
  clientReceivables: any[];
}

export default function SalesReceivablesTop3({ clientReceivables }: SalesReceivablesTop3Props) {
  const { t, formatCurrency } = useLanguage();

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm flex flex-col h-full">
       <h3 className="font-bold text-sm text-neutral-800 dark:text-white flex items-center gap-2 mb-4">
          {t('📄 미수금 발생 거래처 Top 3')}</h3>
       <div className="space-y-3 flex-1 min-h-0 overflow-y-auto no-scrollbar">
         {clientReceivables.filter(c => c.receivable > 0).slice(0, 3).map((client, idx) => (
           <div key={client.name} className="flex justify-between items-center p-3 bg-orange-50/50 dark:bg-orange-950/20 rounded-xl">
             <div className="flex items-center gap-3">
               <span className="w-5 h-5 bg-orange-100 dark:bg-orange-900 text-orange-600 dark:text-orange-400 rounded-md flex items-center justify-center text-xs font-bold">
                 {idx + 1}
               </span>
               <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">{client.name}</span>
             </div>
             <span className="text-xs font-bold text-orange-600 dark:text-orange-400">
               {formatCurrency(client.receivable)}</span>
           </div>
         ))}
         {clientReceivables.filter(c => c.receivable > 0).length === 0 && (
           <div className="text-center py-8 text-xs font-bold text-neutral-400">
             {t('현재 미수금이 발생한 거래처가 없습니다.')}</div>
         )}
       </div>
    </div>
  );
}
