"use client";

import React, { useMemo } from 'react';
import { usePagination } from "@/hooks/usePagination"
import Pagination from "@/components/common/Pagination"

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
  const filteredOrders = useMemo(() => {
    return salesOrders.filter(o => 
      !search || 
      o.client?.toLowerCase().includes(search.toLowerCase()) || 
      o.title?.toLowerCase().includes(search.toLowerCase())
    );
  }, [salesOrders, search]);

  const { paginatedData, currentPage, totalPages, totalCount, itemsPerPage, setCurrentPage, resetPage } = usePagination(filteredOrders, 20)

  React.useEffect(() => {
    resetPage()
  }, [search, resetPage])

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4 flex flex-col max-h-[85vh] md:max-h-full h-full">
      <div className="flex justify-between items-center flex-wrap gap-2 shrink-0">
        <h3 className="font-bold text-sm text-neutral-800 dark:text-white">접수된 주문서(수주/발주) 목록</h3>
        <input 
          type="text"
          placeholder="거래처 또는 적요 검색..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="px-3 py-1.5 text-xs border border-neutral-250 rounded-lg dark:border-neutral-800 bg-transparent text-neutral-800 dark:text-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
      </div>
      <div className="overflow-y-auto no-scrollbar flex-1 relative border-t border-neutral-200 dark:border-neutral-800">
        <table className="w-full text-xs text-left text-neutral-500 dark:text-neutral-400">
          <thead className="text-[10px] text-neutral-700 uppercase bg-neutral-50 dark:bg-neutral-850/50 dark:text-neutral-400 font-extrabold sticky top-0 z-10 backdrop-blur-sm">
            <tr>
              <th className="px-4 py-3 whitespace-nowrap">구분</th>
              <th className="px-4 py-3 whitespace-nowrap">거래처</th>
              <th className="px-4 py-3 whitespace-nowrap">적요</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">금액</th>
              <th className="px-4 py-3 text-center whitespace-nowrap">지점</th>
              <th className="px-4 py-3 text-center whitespace-nowrap">상태</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-bold">
            {paginatedData.map(o => (
              <tr key={o.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30 transition-colors">
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-[10px] ${o.type === 'SALE' ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/40' : 'bg-orange-50 text-orange-600 dark:bg-orange-950/40'}`}>
                    {o.type === 'SALE' ? '수주' : '발주'}
                  </span>
                </td>
                <td className="px-4 py-3 text-neutral-800 dark:text-neutral-200">{o.client}</td>
                <td className="px-4 py-3 text-neutral-800 dark:text-neutral-200 truncate max-w-[120px]" title={o.title}>{o.title}</td>
                <td className="px-4 py-3 text-right text-neutral-900 dark:text-neutral-100 tabular-nums">{o.amount?.toLocaleString()}원</td>
                <td className="px-4 py-3 text-center">{o.branch_id || "본사"}</td>
                <td className="px-4 py-3 text-center">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] whitespace-nowrap ${
                    o.status === 'APPROVED' ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/30' :
                    o.status === 'CANCELED' ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/30' : 'bg-yellow-50 text-yellow-600 dark:bg-yellow-950/30'
                  }`}>
                    {o.status === 'APPROVED' ? '확정' : o.status === 'CANCELED' ? '취소' : '대기'}
                  </span>
                </td>
              </tr>
            ))}
            {salesOrders.length === 0 && (
              <tr>
                <td colSpan={6} className="text-center py-12 text-neutral-400 italic">등록된 주문 내역이 없습니다.</td>
              </tr>
            )}
          </tbody>
        </table>
    </div>
      <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 shrink-0">
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalCount={totalCount}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
        />
      </div>
    </div>
  );
}
