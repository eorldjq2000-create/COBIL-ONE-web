"use client";

import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { usePagination } from "@/hooks/usePagination";
import Pagination from "@/components/common/Pagination";
import { useLanguage } from "@/contexts/LanguageContext";

interface CollectionLogsTableProps {
  collections: any[];
  canWrite: boolean;
  setShowCollectionForm: (show: boolean) => void;
  handleDeleteCollection: (id: string) => void;
}

export default function CollectionLogsTable({
  collections,
  canWrite,
  setShowCollectionForm,
  handleDeleteCollection,
}: CollectionLogsTableProps) {
  const { t, formatCurrency } = useLanguage();

  const { 
    paginatedData: paginatedCollections, 
    currentPage: currentColPage, 
    totalPages: totalColPages, 
    totalCount: totalColCount, 
    itemsPerPage: colItemsPerPage, 
    setCurrentPage: setColPage 
  } = usePagination(collections, 10);

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm space-y-4">
      <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
        <h3 className="font-extrabold text-gray-800 dark:text-gray-100 text-sm">{t('💵 최근 수금 전표 내역')}</h3>
        {canWrite && (
          <button
            onClick={() => setShowCollectionForm(true)}
            className="px-3 py-1.5 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition"
          >
            <Plus className="w-3.5 h-3.5" /> {t('수금 등록')}
          </button>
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
                  <td className="px-3 py-2.5 text-right font-extrabold text-green-600">{formatCurrency((item.amount || 0))}</td>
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
  );
}
