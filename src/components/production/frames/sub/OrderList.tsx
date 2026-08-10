"use client"

import React, { useRef } from 'react'
import { Plus, ChevronRight, Play, CheckCircle, ArrowRightLeft, Layers, Download, Upload } from "lucide-react"
import GooDropdown from '@/components/ui/GooDropdown';
import { useLanguage } from "@/contexts/LanguageContext";

interface OrderListProps {
  orders: any[]
  warehouses: any[]
  orderStatusFilter: string
  setOrderStatusFilter: (v: string) => void
  orderWarehouseFilter: string
  setOrderWarehouseFilter: (v: string) => void
  expandedOrderSections: Record<string, boolean>
  setExpandedOrderSections: React.Dispatch<React.SetStateAction<Record<string, boolean>>>
  handleStatusChange: (order: any, currentStatus: string) => void
  setShowOrderForm: (v: boolean) => void
  setShowOrderMoveModal: (v: any) => void
  handleProductionExcelUpload: (e: React.ChangeEvent<HTMLInputElement>) => void
  downloadOrdersExcel: () => void
  processingOrderId?: string | null
  openOrderFormModal?: () => void
}

export default function OrderList({
  orders,
  warehouses,
  orderStatusFilter,
  setOrderStatusFilter,
  orderWarehouseFilter,
  setOrderWarehouseFilter,
  expandedOrderSections,
  setExpandedOrderSections,
  handleStatusChange,
  setShowOrderForm,
  setShowOrderMoveModal,
  handleProductionExcelUpload,
  downloadOrdersExcel,
  processingOrderId,
  openOrderFormModal
}: OrderListProps) {
    const { t } = useLanguage();
  const fileInputRef = useRef<HTMLInputElement>(null)

  const STATUS_MAP: Record<string, string> = { PLANNED: '계획(대기)', IN_PROGRESS: '생산 중', COMPLETED: '완료' }
  const STATUS_COLOR: Record<string, string> = { 
    PLANNED: 'bg-gray-100 text-gray-600', 
    IN_PROGRESS: 'bg-blue-100 text-blue-700 font-bold', 
    COMPLETED: 'bg-green-100 text-green-700 font-bold' 
  }

  const filteredOrders = orders.filter(o => {
    if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false
    if (orderWarehouseFilter !== 'all' && o.warehouse_id !== orderWarehouseFilter) return false
    return true
  })

  const orderWarehouses = Array.from(new Set(orders.map(o => o.warehouse_id).filter(Boolean)))
  const getWarehouseName = (id: string) => warehouses.find(w => w.id === id)?.name || id || '미지정'

  const grouped: Record<string, typeof orders> = {}
  if (orderWarehouseFilter !== 'all') {
    grouped[orderWarehouseFilter] = filteredOrders
  } else {
    filteredOrders.forEach(o => {
      const key = o.warehouse_id || '__none__'
      if (!grouped[key]) grouped[key] = []
      grouped[key].push(o)
    })
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
        <button onClick={openOrderFormModal || (() => setShowOrderForm(true))} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-all shadow-md active:scale-[0.98]">
          <Plus className="w-4 h-4" /> {t('생산지시 발령')}</button>
        <div className="flex gap-2">
          <input type="file" ref={fileInputRef} className="hidden" accept=".xlsx, .xls" onChange={handleProductionExcelUpload} />
          <button onClick={() => fileInputRef.current?.click()} className="flex-1 sm:flex-initial px-4 py-2 border border-gray-300 hover:bg-gray-50 text-gray-700 rounded-xl text-xs font-bold flex items-center justify-center gap-1">
            <Upload className="w-3.5 h-3.5" /> {t('엑셀 등록')}</button>
          <button onClick={downloadOrdersExcel} className="flex-1 sm:flex-initial px-4 py-2 border border-gray-300 hover:bg-gray-50 text-gray-700 rounded-xl text-xs font-bold flex items-center justify-center gap-1">
            <Download className="w-3.5 h-3.5" /> {t('엑셀 출력')}</button>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold text-gray-500">{t('상태:')}</span>
          {[{v:'all',l:'전체'},{v:'PLANNED',l:'계획'},{v:'IN_PROGRESS',l:'생산중'},{v:'COMPLETED',l:'완료'}].map(({v,l}) => (
            <button key={v} onClick={() => setOrderStatusFilter(v)}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${orderStatusFilter === v ? 'bg-indigo-600 text-white border-indigo-600 font-bold' : 'bg-white dark:bg-neutral-900 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-neutral-700 hover:border-indigo-400'}`}>
              {l}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <span className="text-xs font-semibold text-gray-500">{t('생산라인:')}</span>
          <GooDropdown 
            options={[
              { label: '전체 생산라인', value: 'all' },
              ...orderWarehouses.map(id => ({ label: getWarehouseName(id as string), value: id as string }))
            ]}
            value={orderWarehouseFilter}
            onChange={(val) => setOrderWarehouseFilter(val)}
          />
        </div>
        <div className="text-xs font-bold text-indigo-600 dark:text-indigo-400 ml-2">{filteredOrders.length}{t('건')}</div>
      </div>

      {filteredOrders.length === 0 ? (
        <div className="py-12 text-center text-gray-400">{t('조건에 맞는 생산지시 내역이 없습니다.')}</div>
      ) : (
        Object.entries(grouped).map(([warehouseId, groupOrders]) => {
          const warehouseName = warehouseId === '__none__' ? '미지정' : getWarehouseName(warehouseId)
          const isExpanded = expandedOrderSections[warehouseId] !== false
          const inProgress = groupOrders.filter(o => o.status === 'IN_PROGRESS').length
          const planned = groupOrders.filter(o => o.status === 'PLANNED').length
          const completed = groupOrders.filter(o => o.status === 'COMPLETED').length
          return (
            <div key={warehouseId} className="bg-white rounded-xl overflow-hidden shadow-sm border border-gray-200">
              <div className="p-4 bg-gray-50/50 border-b flex items-center justify-between cursor-pointer" onClick={() => setExpandedOrderSections(prev => ({ ...prev, [warehouseId]: !isExpanded }))}>
                <div className="flex items-center gap-2">
                  <ChevronRight className={`w-4 h-4 text-gray-400 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                  <span className="font-bold text-gray-900 text-base">{warehouseName} {t('생산라인')}</span>
                  <span className="text-xs text-gray-400 ml-1">{t('총')}{groupOrders.length}{t('건')}</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  {planned > 0 && <span className="bg-gray-100 px-2 py-0.5 rounded text-gray-600 font-medium">{t('대기')}{planned}</span>}
                  {inProgress > 0 && <span className="bg-blue-100 px-2 py-0.5 rounded text-blue-700 font-bold animate-pulse">{t('생산중')}{inProgress}</span>}
                  {completed > 0 && <span className="bg-green-100 px-2 py-0.5 rounded text-green-700 font-bold">{t('완료')}{completed}</span>}
                </div>
              </div>

              {isExpanded && (
                <div className="divide-y divide-gray-100">
                  {groupOrders.map(o => (
                    <div key={o.id} className="p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:bg-gray-50/50">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <strong className="text-gray-900 text-base">{o.product_name}</strong>
                          <span className={`text-[11px] px-2 py-0.5 rounded-full ${STATUS_COLOR[o.status] || ''}`}>{STATUS_MAP[o.status] || o.status}</span>
                        </div>
                        <div className="flex items-center gap-4 text-xs text-gray-500 flex-wrap">
                          <span>{t('계획수량:')}<strong className="text-gray-800">{o.planned_qty}{t('개')}</strong></span>
                          <span>{t('목표완료일:')}<strong className="text-gray-800">{o.planned_date}</strong></span>
                        </div>
                        {o.required_materials?.length > 0 && (
                          <div className="mt-2 bg-gray-50 p-2.5 rounded-lg border border-gray-100 max-w-lg">
                            <p className="text-[10px] font-bold text-gray-400 uppercase flex items-center gap-1 mb-1.5"><Layers className="w-3 h-3"/> {t('소요 자재 목록')}</p>
                            <div className="grid grid-cols-2 gap-1.5">
                              {o.required_materials.map((m: any, i: number) => (
                                <div key={i} className="text-xs flex justify-between items-center p-1 bg-white rounded border">
                                  <span className="text-gray-600">{m.name}</span>
                                  <span className="font-bold text-gray-800">{m.required_qty} {m.unit}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="flex gap-2 w-full md:w-auto shrink-0 justify-end">
                        {o.status !== 'COMPLETED' && (
                          <button onClick={() => setShowOrderMoveModal({ id: o.id, current_warehouse: o.warehouse_id })} className="px-3 py-2 border rounded-lg text-xs font-bold flex items-center gap-1">
                            <ArrowRightLeft className="w-3.5 h-3.5" /> {t('라인 이동')}</button>
                        )}
                        {o.status === 'PLANNED' && (
                          <button 
                            disabled={processingOrderId === o.id}
                            onClick={() => handleStatusChange(o, 'PLANNED')} 
                            className="px-3 py-2 bg-indigo-50 text-indigo-600 disabled:opacity-50 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="w-3.5 h-3.5"/> {processingOrderId === o.id ? t('처리 중...') : t('생산 시작')}
                          </button>
                        )}
                        {o.status === 'IN_PROGRESS' && (
                          <button 
                            disabled={processingOrderId === o.id}
                            onClick={() => handleStatusChange(o, 'IN_PROGRESS')} 
                            className="px-3 py-2 bg-green-600 text-white disabled:opacity-50 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle className="w-3.5 h-3.5"/> {processingOrderId === o.id ? t('처리 중...') : t('생산 완료')}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })
      )}
    </div>
  )
}
