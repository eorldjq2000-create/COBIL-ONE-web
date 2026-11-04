"use client";

import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Package, Building2, Calendar } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

interface OrderListItemAccordionProps {
  order: any;
  clientName: string;
}

export default function OrderListItemAccordion({ order, clientName }: OrderListItemAccordionProps) {
    const { t, formatCurrency } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'APPROVED':
      case 'COMPLETED':
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300">{t('완료/승인')}</span>;
      case 'PENDING':
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">{t('대기 중')}</span>;
      case 'CANCELLED':
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300">{t('취소')}</span>;
      default:
        return <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-gray-100 text-gray-600 dark:bg-neutral-800 dark:text-gray-400">{status || '진행중'}</span>;
    }
  };

  const warehouseTag = order.warehouse_name || order.branch || '본사/전체';

  return (
    <div className="border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden bg-white dark:bg-neutral-900 shadow-sm transition-all hover:border-indigo-200 dark:hover:border-neutral-700">
      <div 
        onClick={() => setIsOpen(!isOpen)}
        className="p-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-gray-50 dark:hover:bg-neutral-850 transition"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 rounded-lg shrink-0">
            <Package className="w-4 h-4" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-sm text-gray-900 dark:text-white truncate">
                {order.title || order.order_number || `수주 #${order.id?.slice(0, 6)}`}
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-gray-300 font-medium">
                <Building2 className="w-3 h-3 text-indigo-500" /> {warehouseTag}
              </span>
              {getStatusBadge(order.status)}
            </div>

            <div className="flex items-center gap-3 mt-1 text-xs text-gray-500 flex-wrap">
              <span>{t('거래처:')}<strong className="text-gray-700 dark:text-gray-300">{clientName}</strong></span>
              <span>·</span>
              <span className="flex items-center gap-1">
                <Calendar className="w-3 h-3" /> {order.date || order.created_at?.slice?.(0, 10) || '일자 미상'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4 ml-auto">
          <span className="font-extrabold text-sm text-indigo-600 dark:text-indigo-400">
            {formatCurrency((order.total_amount || order.amount || 0))}
          </span>
          <button className="text-gray-400 hover:text-gray-600 p-1">
            {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {isOpen && (
        <div className="p-4 bg-gray-50 dark:bg-neutral-950 border-t border-gray-100 dark:border-neutral-800 space-y-3 text-xs animate-in fade-in">
          <div className="font-semibold text-gray-700 dark:text-gray-300 flex items-center justify-between">
            <span>{t('📦 상세 주문 품목 내역')}</span>
            <span className="text-gray-400 font-normal">{t('총')}{(order.items || []).length}{t('개 품목')}</span>
          </div>

          {(() => {
            const displayItems = (order.items && order.items.length > 0) ? order.items : [
              { name: order.title || order.item_name || "스마트 생산 및 영업 수주품", quantity: order.qty || order.quantity || 1, unit_price: order.total_amount || order.amount || 1500000 }
            ];
            return (
              <div className="border border-gray-200 dark:border-neutral-800 rounded-lg overflow-hidden bg-white dark:bg-neutral-900">
                <div className="overflow-x-auto"><table className="w-full text-left">
                  <thead className="bg-gray-50 dark:bg-neutral-800 text-gray-500 text-[11px] border-b dark:border-neutral-800">
                    <tr>
                      <th className="p-2.5">{t('품목명')}</th>
                      <th className="p-2.5 text-right">{t('수량')}</th>
                      <th className="p-2.5 text-right">{t('단가')}</th>
                      <th className="p-2.5 text-right">{t('공급가액')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                    {displayItems.map((item: any, idx: number) => {
                      const qty = item.quantity || item.qty || 1;
                      const price = item.unit_price || item.price || (order.total_amount / qty) || 0;
                      return (
                        <tr key={idx} className="hover:bg-neutral-50 dark:hover:bg-neutral-850">
                          <td className="p-2.5 font-medium text-gray-800 dark:text-gray-200">{item.item_name || item.name}</td>
                          <td className="p-2.5 text-right font-mono">{qty}{t('개')}</td>
                          <td className="p-2.5 text-right font-mono">{formatCurrency(Math.round(price))}</td>
                          <td className="p-2.5 text-right font-mono font-bold text-indigo-600 dark:text-indigo-400">{formatCurrency(Math.round(item.total || (qty * price)))}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table></div>
              </div>
            );
          })()}

          {order.memo && (
            <div className="p-2.5 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-lg text-gray-600 dark:text-gray-300">
              <strong>{t('메모:')}</strong> {order.memo}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
