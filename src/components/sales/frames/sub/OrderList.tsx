"use client";

import React, { useState, useMemo } from 'react';
import OrderListItemAccordion from './OrderListItemAccordion';
import OrderListPaginationBar from './OrderListPaginationBar';
import { useLanguage } from "@/contexts/LanguageContext";

interface OrderListProps {
  salesOrders: any[];
  search: string;
  setSearch: React.Dispatch<React.SetStateAction<string>>;
}

export default function OrderList({
  salesOrders,
  search,
  setSearch
}: OrderListProps) {
  const { t } = useLanguage();
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // 빈 화면 처리를 위해 실제 데이터만 사용
  const effectiveOrders = useMemo(() => {
    return salesOrders || [];
  }, [salesOrders]);

  const filteredOrders = useMemo(() => {
    return effectiveOrders.filter(o => {
      const matchSearch = !search || 
        (o.client || o.client_name || '').toLowerCase().includes(search.toLowerCase()) || 
        (o.title || '').toLowerCase().includes(search.toLowerCase()) ||
        (o.memo || '').toLowerCase().includes(search.toLowerCase());
      
      const matchMonth = !selectedMonth || (o.date || o.created_at || '').startsWith(selectedMonth);
      return matchSearch && matchMonth;
    });
  }, [effectiveOrders, search, selectedMonth]);

  const totalPages = Math.ceil(filteredOrders.length / pageSize);
  const paginatedOrders = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredOrders.slice(start, start + pageSize);
  }, [filteredOrders, currentPage, pageSize]);

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-4 flex flex-col h-full">
      <div className="flex justify-between items-center flex-wrap gap-3 shrink-0">
        <div>
          <h3 className="font-bold text-base text-gray-900 dark:text-white">{t('접수된 수주/발주 목록')}</h3>
          <p className="text-xs text-gray-400 mt-0.5">{t('클릭 시 하위 상세 품목 및 창고 정보를 확인합니다.')}</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <input 
            type="month" 
            value={selectedMonth}
            onChange={(e) => {
              setSelectedMonth(e.target.value);
              setCurrentPage(1);
            }}
            className="px-2.5 py-1.5 text-xs border border-gray-300 dark:border-neutral-700 rounded-lg bg-transparent text-gray-800 dark:text-gray-200 font-medium"
          />
          {selectedMonth && (
            <button 
              onClick={() => { setSelectedMonth(''); setCurrentPage(1); }}
              className="text-xs text-indigo-500 hover:underline"
            >
              {t('월 초기화')}</button>
          )}

          <input 
            type="text"
            placeholder={t('거래처/적요/메모 통합 검색...')}
            value={search}
            onChange={e => {
              setSearch(e.target.value);
              setCurrentPage(1);
            }}
            className="px-3 py-1.5 text-xs border border-gray-300 dark:border-neutral-700 rounded-lg bg-transparent text-gray-800 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 w-48"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 min-h-[350px]">
        {paginatedOrders.length === 0 ? (
          <div className="py-16 text-center text-xs text-gray-400">
            {t('조회 조건에 일치하는 수주/발주 내역이 없습니다.')}</div>
        ) : (
          paginatedOrders.map(o => (
            <OrderListItemAccordion 
              key={o.id} 
              order={o} 
              clientName={o.client || o.client_name || '일반 거래처'} 
            />
          ))
        )}
      </div>

      <OrderListPaginationBar 
        currentPage={currentPage}
        totalPages={totalPages}
        pageSize={pageSize}
        totalItems={filteredOrders.length}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
      />
    </div>
  );
}
