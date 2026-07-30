"use client";

import React from 'react';
import { Search, Plus, Trash2, Camera } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

type OrderStatus = 'QUOTE' | 'ORDER' | 'SHIPPING' | 'DELIVERED' | 'CANCELED';
const STATUS_LABELS: Record<OrderStatus, { label: string; color: string }> = {
  QUOTE:     { label: '견적',    color: 'bg-gray-100 text-gray-600' },
  ORDER:     { label: '주문확정', color: 'bg-blue-100 text-blue-700' },
  SHIPPING:  { label: '출하중',  color: 'bg-yellow-100 text-yellow-700' },
  DELIVERED: { label: '납품완료', color: 'bg-green-100 text-green-700' },
  CANCELED:  { label: '취소',    color: 'bg-red-100 text-red-700' },
};


interface SalesTabProps {
  salesOrders: any[];
  search: string;
  setSearch: (s: string) => void;
  filterStatus: string;
  setFilterStatus: (s: string) => void;
  canWrite: boolean;
  setShowForm: (show: boolean) => void;
  setShowOcrModal: (show: boolean) => void;
  handleDeleteSalesOrder: (id: string) => void;
}

export default function SalesTab({
  salesOrders,
  search,
  setSearch,
  filterStatus,
  setFilterStatus,
  canWrite,
  setShowForm,
  setShowOcrModal,
  handleDeleteSalesOrder,
}: SalesTabProps) {
    const { t, formatCurrency } = useLanguage();
  
  const filtered = salesOrders.filter(o => {
    const matchesSearch = 
      (o.client || '').toLowerCase().includes(search.toLowerCase()) ||
      (o.title || '').toLowerCase().includes(search.toLowerCase());
    
    if (filterStatus === 'ALL') return matchesSearch;
    return matchesSearch && o.status === filterStatus;
  });

  return (
    <div className="space-y-4">
      {/* Search and Action Bar */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-4 rounded-xl flex flex-wrap items-center justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-2 w-full sm:max-w-xs">
          <div className="relative w-full">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder={t('거래처 또는 적요 검색...')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 border border-gray-300 dark:border-neutral-700 bg-transparent rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <select
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value)}
            className="px-3 py-2 border border-gray-300 dark:border-neutral-700 bg-transparent rounded-lg text-sm"
          >
            <option value="ALL">{t('전체 상태')}</option>
            <option value="QUOTE">{t('견적')}</option>
            <option value="ORDER">{t('주문확정')}</option>
            <option value="SHIPPING">{t('출하중')}</option>
            <option value="DELIVERED">{t('납품완료')}</option>
            <option value="CANCELED">{t('취소')}</option>
          </select>

          {canWrite && (
            <>
              <button
                onClick={() => setShowOcrModal(true)}
                className="px-4 py-2 border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 rounded-lg text-xs font-bold shadow-sm flex items-center gap-1.5"
              >
                <Camera className="w-4 h-4" />
                {t('OCR 영수증 분석')}</button>
              <button
                onClick={() => setShowForm(true)}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold shadow-sm flex items-center gap-1"
              >
                <Plus className="w-4 h-4" />
                {t('매출 등록')}</button>
            </>
          )}
        </div>
      </div>

      {/* Sales List Table */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-gray-50 dark:bg-neutral-800 text-xs font-bold text-gray-500 uppercase">
            <tr>
              <th className="px-6 py-3">{t('거래일시')}</th>
              <th className="px-6 py-3">{t('지점')}</th>
              <th className="px-6 py-3">{t('구분')}</th>
              <th className="px-6 py-3">{t('거래처')}</th>
              <th className="px-6 py-3">{t('적요')}</th>
              <th className="px-6 py-3 text-right">{t('금액')}</th>
              <th className="px-6 py-3 text-center">{t('상태')}</th>
              <th className="px-6 py-3 text-center">{t('작성자')}</th>
              {canWrite && <th className="px-6 py-3 text-center w-10">{t('액션')}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-neutral-850 font-medium">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={canWrite ? 9 : 8} className="py-10 text-center text-gray-500">
                  {t('표시할 매출 내역이 없습니다.')}</td>
              </tr>
            ) : (
              filtered.map(order => {
                const badge = STATUS_LABELS[order.status as keyof typeof STATUS_LABELS] || { label: order.status, color: 'bg-neutral-100' };
                const isSale = order.type === 'SALE';
                const createdDate = order.created_at?.toMillis 
                  ? new Date(order.created_at.toMillis()).toLocaleString() 
                  : '-';

                return (
                  <tr key={order.id} className="hover:bg-gray-50 dark:hover:bg-neutral-850/50">
                    <td className="px-6 py-4 text-xs font-mono text-gray-500">{createdDate}</td>
                    <td className="px-6 py-4">{order.branch_id || '본사'}</td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                        isSale ? 'bg-blue-50 text-blue-600' : 'bg-red-50 text-red-600'
                      }`}>
                        {isSale ? '매출' : '매입'}
                      </span>
                    </td>
                    <td className="px-6 py-4 font-bold">{order.client}</td>
                    <td className="px-6 py-4 truncate max-w-[200px]" title={order.title}>{order.title}</td>
                    <td className={`px-6 py-4 text-right font-extrabold ${isSale ? 'text-blue-600' : 'text-red-500'}`}>
                      {isSale ? '+' : '-'}{order.amount ? formatCurrency(order.amount) : ""}</td>
                    <td className="px-6 py-4 text-center">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${badge.color}`}>
                        {badge.label}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-center text-xs text-gray-500">{order.creator_name || '관리자'}</td>
                    {canWrite && (
                      <td className="px-6 py-4 text-center">
                        <button
                          onClick={() => handleDeleteSalesOrder(order.id)}
                          className="p-1 hover:text-red-500 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
