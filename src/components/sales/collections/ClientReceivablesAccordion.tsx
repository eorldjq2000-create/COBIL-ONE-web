"use client";

import React, { useState, useEffect } from 'react';
import { Search, ChevronDown, ChevronUp } from 'lucide-react';
import { usePagination } from "@/hooks/usePagination";
import Pagination from "@/components/common/Pagination";
import { useLanguage } from "@/contexts/LanguageContext";

interface ClientReceivablesAccordionProps {
  clientReceivables: any[];
}

export default function ClientReceivablesAccordion({ clientReceivables }: ClientReceivablesAccordionProps) {
  const { t, formatCurrency } = useLanguage();
  const [receiveSearch, setReceiveSearch] = useState('');
  const [expandedClient, setExpandedClient] = useState<string | null>(null);

  const filteredReceivables = clientReceivables.filter(c =>
    c.name.toLowerCase().includes(receiveSearch.toLowerCase())
  );

  const { 
    paginatedData: paginatedReceivables, 
    currentPage: currentRecPage, 
    totalPages: totalRecPages, 
    totalCount: totalRecCount, 
    itemsPerPage: recItemsPerPage, 
    setCurrentPage: setRecPage, 
    resetPage: resetRecPage 
  } = usePagination(filteredReceivables, 10);

  useEffect(() => {
    resetRecPage();
  }, [receiveSearch, resetRecPage]);

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm space-y-4">
      <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
        <h3 className="font-extrabold text-gray-800 dark:text-gray-100 text-sm">{t('📊 거래처별 미수금 분석 (아코디언)')}</h3>
        <div className="relative max-w-xs">
          <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={t('거래처 검색...')}
            value={receiveSearch}
            onChange={e => setReceiveSearch(e.target.value)}
            className="pl-8 pr-3 py-1 border border-gray-300 dark:border-neutral-700 bg-transparent rounded-lg text-xs"
          />
        </div>
      </div>

      <div className="space-y-2">
        {filteredReceivables.length === 0 ? (
          <div className="py-8 text-center text-xs text-gray-400">{t('등록된 거래처 미수금 데이터가 없습니다.')}</div>
        ) : (
          paginatedReceivables.map(c => {
            const isExpanded = expandedClient === c.name;
            const rate = c.totalSales > 0 ? Math.round((c.totalCollected / c.totalSales) * 100) : 0;
            return (
              <div key={c.name} className="border border-gray-100 dark:border-neutral-800 rounded-xl overflow-hidden text-xs">
                <div 
                  onClick={() => setExpandedClient(isExpanded ? null : c.name)}
                  className="p-3 bg-gray-50/50 dark:bg-neutral-850 hover:bg-gray-100 dark:hover:bg-neutral-800 transition flex items-center justify-between cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-gray-900 dark:text-white">{c.name}</span>
                    {c.receivable > 0 ? (
                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-red-100 text-red-600 font-bold">{t('미수금 보유')}</span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-green-100 text-green-700 font-bold">{t('완납')}</span>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <span className="font-extrabold text-red-500">{formatCurrency(c.receivable)}</span>
                      <span className="text-[10px] text-gray-400 block">{t('수금율')}{rate}%</span>
                    </div>
                    {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                  </div>
                </div>

                {isExpanded && (
                  <div className="p-3 bg-white dark:bg-neutral-900 border-t border-gray-100 dark:border-neutral-800 space-y-2 animate-in fade-in">
                    <div className="flex justify-between text-[11px] text-gray-500">
                      <span>{t('총 누적 매출:')}<strong>{formatCurrency(c.totalSales)}</strong></span>
                      <span>{t('총 수금 완료:')}<strong className="text-green-600">{formatCurrency(c.totalCollected)}</strong></span>
                    </div>
                    <div className="w-full bg-gray-100 dark:bg-neutral-800 h-2 rounded-full overflow-hidden">
                      <div className="bg-indigo-500 h-full rounded-full" style={{ width: `${Math.min(100, rate)}%` }} />
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="mt-4">
        <Pagination
          currentPage={currentRecPage}
          totalPages={totalRecPages}
          totalCount={totalRecCount}
          itemsPerPage={recItemsPerPage}
          onPageChange={setRecPage}
        />
      </div>
    </div>
  );
}
