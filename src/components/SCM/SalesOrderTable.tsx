"use client";

import React, { useState } from "react"
import { SalesOrder, OrderItem } from "@/hooks/useSalesOrders"
import { Eye, X, FileText } from "lucide-react"
import { usePagination } from "@/hooks/usePagination"
import Pagination from "@/components/common/Pagination"
import { useLanguage } from "@/contexts/LanguageContext";
import { useDesignMode } from "@/contexts/DesignModeContext";
import LiquidGlassCard from "@/components/common/LiquidGlassCard";

interface SalesOrderTableProps {
  orders: SalesOrder[]
  searchTerm: string
  onGetItems: (orderId: string) => Promise<OrderItem[]>
}

export default function SalesOrderTable({ orders, searchTerm, onGetItems }: SalesOrderTableProps) {
  const { t } = useLanguage();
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
                <button onClick={() => handleViewDetails(order)} className="p-1.5 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl text-xs font-bold">
                  {t('상세')}
                </button>
              }
            >
              <div className="space-y-2 text-sm">
                <div className="flex justify-between items-center text-neutral-600 dark:text-neutral-300">
                  <span>{t('거래처')}</span>
                  <span className="font-bold text-neutral-900 dark:text-white">{order.client_name}</span>
                </div>
                <div className="flex justify-between items-center text-neutral-500 text-xs">
                  <span>{t('총액')}</span>
                  <span className="font-extrabold text-blue-600 dark:text-blue-400 font-mono text-base">₩{order.total_amount.toLocaleString()}</span>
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
                  {order.total_amount.toLocaleString()}{t('원')}</td>
                <td className="p-4 font-medium text-neutral-600 dark:text-neutral-400">{order.delivery_date}</td>
                <td className="p-4 text-center">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${
                    order.status === 'SHIPPED' ? 'bg-green-100 text-green-700 dark:bg-green-950/30 dark:text-green-400' :
                    order.status === 'PENDING' ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400' :
                    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-400'
                  }`}>{order.status === 'SHIPPED' ? '출고 완료' : order.status === 'PENDING' ? '출고 대기' : '취소됨'}</span>
                </td>
                <td className="p-4 pr-6 text-right">
                  <button onClick={() => handleViewDetails(order)} className="p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors inline-flex items-center gap-1 font-semibold text-xs">
                    <Eye className="w-4 h-4" /> {t('상세 보기')}</button>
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

      {selectedOrder && (
        <div className="fixed inset-0 bg-neutral-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-2xl w-full max-w-lg p-6 relative overflow-hidden animate-in zoom-in-95 duration-200">
            <button onClick={() => setSelectedOrder(null)} className="absolute top-4 right-4 p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"><X className="w-5 h-5 text-neutral-400" /></button>

            <div className="flex items-center space-x-3 mb-6">
              <FileText className="w-6 h-6 text-blue-600" />
              <div>
                <h3 className="text-lg font-bold text-neutral-900 dark:text-white">{t('수주 명세 상세 정보')}</h3>
                <span className="text-xs text-neutral-400 font-mono">{selectedOrder.order_number}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-6 text-sm">
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-neutral-100 dark:border-neutral-800">
                <span className="text-xs text-neutral-400 block mb-1">{t('거래처')}</span>
                <span className="font-bold text-neutral-900 dark:text-white">{selectedOrder.client_name}</span>
              </div>
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-neutral-100 dark:border-neutral-800">
                <span className="text-xs text-neutral-400 block mb-1">{t('납기 기한')}</span>
                <span className="font-semibold text-neutral-700 dark:text-neutral-200">{selectedOrder.delivery_date}</span>
              </div>
            </div>

            <div className="mb-6">
              <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3">{t('수주 제품 명세')}</h4>
              {loading ? (
                <div className="text-center py-4 text-xs text-neutral-500">{t('품목 명세 조회 중...')}</div>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {items.map((item, idx) => (
                    <div key={idx} className="flex justify-between items-center p-3 bg-neutral-50 dark:bg-neutral-800/20 rounded-xl text-sm border border-neutral-100/50 dark:border-neutral-800">
                      <div>
                        <div className="font-bold text-neutral-800 dark:text-neutral-200">{item.item_name}</div>
                        <div className="text-xs text-neutral-400">{t('수량:')}{item.qty}{t('개')}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-neutral-900 dark:text-white font-mono">{(item.qty * item.unit_price).toLocaleString()}{t('원')}</div>
                        <div className="text-[10px] text-neutral-400 font-mono">{t('단가:')}{item.unit_price.toLocaleString()}{t('원')}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedOrder.memo && (
              <div className="p-3 bg-blue-50/30 dark:bg-blue-950/10 border border-blue-100/30 rounded-2xl text-xs text-neutral-500 dark:text-neutral-400 mb-6">
                <strong>{t('비고:')}</strong> {selectedOrder.memo}
              </div>
            )}

            <div className="flex justify-between items-center border-t border-neutral-200 dark:border-neutral-800 pt-4">
              <div>
                <span className="text-xs text-neutral-400 block">{t('총액')}</span>
                <span className="font-bold text-xl text-blue-600 dark:text-blue-400 font-mono">{selectedOrder.total_amount.toLocaleString()}{t('원')}</span>
              </div>
              <button onClick={() => setSelectedOrder(null)} className="py-3 px-6 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-xl font-bold transition-colors text-sm">{t('닫기')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
