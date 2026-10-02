"use client";

import React, { useState } from "react"
import { SalesOrder, OrderItem } from "@/hooks/useSalesOrders"
import { Eye, Copy } from "lucide-react"
import { usePagination } from "@/hooks/usePagination"
import Pagination from "@/components/common/Pagination"
import { useLanguage } from "@/contexts/LanguageContext";
import { useDesignMode } from "@/contexts/DesignModeContext";
import LiquidGlassCard from "@/components/common/LiquidGlassCard";
import { SalesOrderDetailModal } from "./SalesOrderDetailModal";

interface SalesOrderTableProps {
  orders: SalesOrder[]
  searchTerm: string
  onGetItems: (orderId: string) => Promise<OrderItem[]>
  onCopyOrder?: (order: SalesOrder, items: OrderItem[]) => void
}

export default function SalesOrderTable({ orders, searchTerm, onGetItems, onCopyOrder }: SalesOrderTableProps) {
  const { t, formatCurrency } = useLanguage();
  const { isLiquidGlassActive } = useDesignMode();
  const [selectedOrder, setSelectedOrder] = useState<SalesOrder | null>(null)
  const [items, setItems] = useState<OrderItem[]>([])
  const [loading, setLoading] = useState(false)

  const handleViewDetails = async (order: SalesOrder) => {
    setSelectedOrder(order)
    setLoading(true)
    setItems([])
    const orderItems = await onGetItems(order.id)
    setItems(orderItems)
    setLoading(false)
  }

  const handleCopyOrder = async (order: SalesOrder, existingItems?: OrderItem[]) => {
    let orderItems = existingItems;
    if (!orderItems || orderItems.length === 0) {
      orderItems = await onGetItems(order.id);
    }
    onCopyOrder?.(order, orderItems || []);
  };

  const filteredOrders = orders.filter(
    o => o.order_number.toLowerCase().includes(searchTerm.toLowerCase()) || 
         o.client_name.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const { paginatedData, currentPage, totalPages, totalCount, itemsPerPage, setCurrentPage, resetPage } = usePagination(filteredOrders, 20)

  React.useEffect(() => {
    resetPage()
  }, [searchTerm, resetPage])

  return (
    <div>
      {isLiquidGlassActive ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
          {paginatedData.map((order) => (
            <LiquidGlassCard
              key={order.id}
              title={order.order_number}
              badge={
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                  order.status === 'SHIPPED' ? 'bg-green-100 text-green-700 dark:bg-green-950/40 dark:text-green-400' :
                  order.status === 'PENDING' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400' :
                  'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400'
                }`}>
                  {order.status === 'SHIPPED' ? t('출고 완료') : order.status === 'PENDING' ? t('출고 대기') : t('취소됨')}
                </span>
              }
              action={
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleCopyOrder(order)}
                    className="p-1.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 rounded-xl text-xs font-bold flex items-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {t('복사')}
                  </button>
                  <button onClick={() => handleViewDetails(order)} className="p-1.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl text-xs font-bold">
                    {t('상세')}
                  </button>
                </div>
              }
            >
              <div className="space-y-2 text-sm">
                <div className="flex justify-between items-center text-neutral-600 dark:text-neutral-300">
                  <span>{t('거래처')}</span>
                  <span className="font-bold text-neutral-900 dark:text-white">{order.client_name}</span>
                </div>
                <div className="flex justify-between items-center text-neutral-500 text-xs">
                  <span>{t('총액')}</span>
                  <span className="font-extrabold text-blue-600 dark:text-blue-400 font-mono text-base">{formatCurrency(order.total_amount)}</span>
                </div>
                <div className="flex justify-between items-center text-neutral-400 text-xs pt-1 border-t border-neutral-100 dark:border-neutral-800">
                  <span>{t('납기 기한')}</span>
                  <span>{order.delivery_date}</span>
                </div>
              </div>
            </LiquidGlassCard>
          ))}
        </div>
      ) : (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500 font-semibold text-xs border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="p-4 pl-6">{t('수주 번호')}</th>
              <th className="p-4">{t('거래처명')}</th>
              <th className="p-4 font-mono">{t('연계 견적 번호')}</th>
              <th className="p-4 text-right">{t('총액')}</th>
              <th className="p-4">{t('납기 기한')}</th>
              <th className="p-4 text-center">{t('진행 상태')}</th>
              <th className="p-4 pr-6 text-right">{t('상세조회')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {paginatedData.map(order => (
              <tr key={order.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/20 transition-colors">
                <td className="p-4 pl-6 font-mono font-bold text-neutral-900 dark:text-white">{order.order_number}</td>
                <td className="p-4">{order.client_name}</td>
                <td className="p-4 font-mono text-neutral-500">{order.estimate_number || "-"}</td>
                <td className="p-4 text-right font-black text-blue-600 dark:text-blue-400 font-mono">
                  {formatCurrency(order.total_amount)}</td>
                <td className="p-4 font-medium text-neutral-600 dark:text-neutral-400">{order.delivery_date}</td>
                <td className="p-4 text-center">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${
                    order.status === 'SHIPPED' ? 'bg-green-100 text-green-700 dark:bg-green-950/30 dark:text-green-400' :
                    order.status === 'PENDING' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400' :
                    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400'
                  }`}>{order.status === 'SHIPPED' ? '출고 완료' : order.status === 'PENDING' ? '출고 대기' : '취소됨'}</span>
                </td>
                <td className="p-4 pr-6 text-right">
                  <div className="inline-flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyOrder(order)}
                      className="p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors inline-flex items-center gap-1 font-semibold text-xs"
                    >
                      <Copy className="w-4 h-4 text-neutral-600 dark:text-neutral-400" />
                      {t('복사')}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleViewDetails(order)}
                      className="p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors inline-flex items-center gap-1 font-semibold text-xs"
                    >
                      <Eye className="w-4 h-4" /> {t('상세 보기')}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="p-4 border-t border-neutral-200 dark:border-neutral-800">
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalCount={totalCount}
          itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage}
        />
      </div>
        </div>
      )}

      <SalesOrderDetailModal
        selectedOrder={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        items={items}
        loading={loading}
        onCopy={handleCopyOrder}
      />
    </div>
  )
}
