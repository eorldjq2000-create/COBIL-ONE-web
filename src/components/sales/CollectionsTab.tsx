"use client";

import React, { useState } from 'react';
import { Search, Plus, Trash2, ChevronDown, ChevronUp, AlertCircle, CheckCircle2 } from 'lucide-react';
import { usePagination } from "@/hooks/usePagination";
import Pagination from "@/components/common/Pagination";
import { useLanguage } from "@/contexts/LanguageContext";

interface CollectionsTabProps {
  collections: any[];
  clientReceivables: any[];
  canWrite: boolean;
  setShowCollectionForm: (show: boolean) => void;
  handleDeleteCollection: (id: string) => void;
}

export default function CollectionsTab({
  collections,
  clientReceivables,
  canWrite,
  setShowCollectionForm,
  handleDeleteCollection,
}: CollectionsTabProps) {
    const { t } = useLanguage();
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

  const { 
    paginatedData: paginatedCollections, 
    currentPage: currentColPage, 
    totalPages: totalColPages, 
    totalCount: totalColCount, 
    itemsPerPage: colItemsPerPage, 
    setCurrentPage: setColPage 
  } = usePagination(collections, 10);

  React.useEffect(() => {
    resetRecPage();
  }, [receiveSearch, resetRecPage]);

  return (
    <div className="space-y-6">
      {/* Receivable Summary Card */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(() => {
          const totalSales = clientReceivables.reduce((sum, c) => sum + (c.totalSales || 0), 0);
          const totalCollected = clientReceivables.reduce((sum, c) => sum + (c.totalCollected || 0), 0);
          const totalReceivables = totalSales - totalCollected;
          const collectRate = totalSales > 0 ? Math.round((totalCollected / totalSales) * 100) : 0;

          return (
            <>
              <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm">
                <div className="text-xs font-bold text-gray-400">{t('총 누적 매출액')}</div>
                <div className="text-2xl font-extrabold text-blue-600 mt-1">{totalSales.toLocaleString()}{t('원')}</div>
              </div>
              <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold text-gray-400">{t('총 누적 수금액')}</div>
                  <span className="text-xs font-bold text-green-600">{t('수금율')}{collectRate}%</span>
                </div>
                <div className="text-2xl font-extrabold text-green-600 mt-1">{totalCollected.toLocaleString()}{t('원')}</div>
                <div className="w-full bg-gray-100 dark:bg-neutral-800 h-1.5 rounded-full mt-2 overflow-hidden">
                  <div className="bg-green-500 h-full rounded-full transition-all" style={{ width: `${Math.min(100, collectRate)}%` }} />
                </div>
              </div>
              <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm">
                <div className="text-xs font-bold text-gray-400">{t('총 잔여 미수금')}</div>
                <div className="text-2xl font-extrabold text-red-500 mt-1">{totalReceivables.toLocaleString()}{t('원')}</div>
              </div>
            </>
          );
        })()}
      </div>

      {/* Main Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Client Receivables Analyzer */}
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
                          <span className="font-extrabold text-red-500">{c.receivable.toLocaleString()}{t('원')}</span>
                          <span className="text-[10px] text-gray-400 block">{t('수금율')}{rate}%</span>
                        </div>
                        {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="p-3 bg-white dark:bg-neutral-900 border-t border-gray-100 dark:border-neutral-800 space-y-2 animate-in fade-in">
                        <div className="flex justify-between text-[11px] text-gray-500">
                          <span>{t('총 누적 매출:')}<strong>{c.totalSales.toLocaleString()}{t('원')}</strong></span>
                          <span>{t('총 수금 완료:')}<strong className="text-green-600">{c.totalCollected.toLocaleString()}{t('원')}</strong></span>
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

        {/* Right: Recent Collection Logs */}
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
            <h3 className="font-extrabold text-gray-800 dark:text-gray-100 text-sm">{t('💵 최근 수금 전표 내역')}</h3>
            {canWrite && (
              <button
                onClick={() => setShowCollectionForm(true)}
                className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition"
              >
                <Plus className="w-3.5 h-3.5" /> {t('수금 등록')}</button>
            )}
          </div>

          <div className="overflow-x-auto text-xs">
            <table className="w-full text-left">
              <thead className="bg-gray-50 dark:bg-neutral-800 text-gray-500 font-bold uppercase border-b dark:border-neutral-800">
                <tr>
                  <th className="px-3 py-2.5">{t('수금일')}</th>
                  <th className="px-3 py-2.5">{t('거래처')}</th>
                  <th className="px-3 py-2.5 text-right">{t('수금액')}</th>
                  <th className="px-3 py-2.5 text-center">{t('결제수단')}</th>
                  {canWrite && <th className="px-3 py-2.5 text-center">{t('삭제')}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-neutral-800 font-medium">
                {paginatedCollections.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-gray-400">{t('등록된 수금 전표가 없습니다.')}</td>
                  </tr>
                ) : (
                  paginatedCollections.map(item => (
                    <tr key={item.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                      <td className="px-3 py-2.5 text-gray-500">{item.date || item.created_at?.slice(0, 10)}</td>
                      <td className="px-3 py-2.5 font-bold text-gray-900 dark:text-white">{item.client_name || item.client}</td>
                      <td className="px-3 py-2.5 text-right font-extrabold text-green-600">₩{(item.amount || 0).toLocaleString()}</td>
                      <td className="px-3 py-2.5 text-center">
                        <span className="px-2 py-0.5 bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-gray-300 rounded text-[10px]">
                          {item.payment_method || '계좌이체'}
                        </span>
                      </td>
                      {canWrite && (
                        <td className="px-3 py-2.5 text-center">
                          <button onClick={() => handleDeleteCollection(item.id)} className="text-gray-400 hover:text-red-500 p-1">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <Pagination
            currentPage={currentColPage}
            totalPages={totalColPages}
            totalCount={totalColCount}
            itemsPerPage={colItemsPerPage}
            onPageChange={setColPage}
          />
        </div>
      </div>
    </div>
  );
}
