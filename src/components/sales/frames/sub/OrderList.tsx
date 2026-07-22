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

  // If salesOrders is empty, use realistic sales & purchase orders sample data
  const effectiveOrders = useMemo(() => {
    if (salesOrders && salesOrders.length > 0) return salesOrders;
    return [
      {
        id: "ord-101",
        title: "[수주] 스마트 제어 메인 기판 모듈 120세트",
        order_number: "PO-2026-8801",
        client_name: "(주)한성정밀",
        client: "(주)한성정밀",
        warehouse_name: "인천 메인 창고 (LOC-A1)",
        status: "APPROVED",
        total_amount: 15000000,
        amount: 15000000,
        created_at: "2026-07-22",
        items: [
          { name: "스마트 제어 메인 기판", qty: 120, unit_price: 100000, total: 12000000 },
          { name: "고속 통신 하네스 케이블", qty: 240, unit_price: 12500, total: 3000000 }
        ]
      },
      {
        id: "ord-102",
        title: "[발주] 고강도 알루미늄 프레임 세트 300조",
        order_number: "PO-2026-8802",
        client_name: "(주)대성기계",
        client: "(주)대성기계",
        warehouse_name: "울산 제2공장 랙 (LOC-B3)",
        status: "PENDING",
        total_amount: 8500000,
        amount: 8500000,
        created_at: "2026-07-21",
        items: [
          { name: "알루미늄 프로파일 4040", qty: 300, unit_price: 25000, total: 7500000 },
          { name: "체결용 스테인리스 코너 브라켓", qty: 1000, unit_price: 1000, total: 1000000 }
        ]
      },
      {
        id: "ord-103",
        title: "[수주] 고용량 리튬이온 배터리 팩 80개",
        order_number: "PO-2026-8803",
        client_name: "삼우전자 주식회사",
        client: "삼우전자 주식회사",
        warehouse_name: "수원 배터리 전용 자재창고",
        status: "COMPLETED",
        total_amount: 24000000,
        amount: 24000000,
        created_at: "2026-07-20",
        items: [
          { name: "리튬이온 배터리 모듈 (48V 100Ah)", qty: 80, unit_price: 300000, total: 24000000 }
        ]
      },
      {
        id: "ord-104",
        title: "[발주] 친환경 방수 실리콘 마감링 2,000개",
        order_number: "PO-2026-8804",
        client_name: "동아케미칼",
        client: "동아케미칼",
        warehouse_name: "안산 자재 보관소",
        status: "PENDING",
        total_amount: 3200000,
        amount: 3200000,
        created_at: "2026-07-19",
        items: [
          { name: "실리콘 링 패킹 O-Ring A급", qty: 2000, unit_price: 1600, total: 3200000 }
        ]
      }
    ];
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
