"use client"

import React, { useRef } from 'react'
import { Plus, ChevronRight, Play, CheckCircle, ArrowRightLeft, X, Layers, Download, Upload } from "lucide-react"
import { OrderFormType } from "@/hooks/useProduction"

interface ProductionOrdersTabProps {
  orders: any[]
  warehouses: any[]
  orderStatusFilter: string
  setOrderStatusFilter: (v: string) => void
  orderWarehouseFilter: string
  setOrderWarehouseFilter: (v: string) => void
  expandedOrderSections: Record<string, boolean>
  setExpandedOrderSections: React.Dispatch<React.SetStateAction<Record<string, boolean>>>
  handleStatusChange: (order: any, currentStatus: string) => void
  showOrderForm: boolean
  setShowOrderForm: (v: boolean) => void
  orderForm: OrderFormType
  setOrderForm: React.Dispatch<React.SetStateAction<OrderFormType>>
  handleOrderCreate: (e: React.FormEvent) => void
  boms: any[]
  showOrderMoveModal: { id: string, current_warehouse: string } | null
  setShowOrderMoveModal: (v: any) => void
  handleOrderMove: (orderId: string, warehouseId: string) => void
  handleProductionExcelUpload: (e: React.ChangeEvent<HTMLInputElement>) => void
  downloadOrdersExcel: () => void
  targetMonth: string
  setTargetMonth: (v: string) => void
}

export default function ProductionOrdersTab({
  orders,
  warehouses,
  orderStatusFilter,
  setOrderStatusFilter,
  orderWarehouseFilter,
  setOrderWarehouseFilter,
  expandedOrderSections,
  setExpandedOrderSections,
  handleStatusChange,
  showOrderForm,
  setShowOrderForm,
  orderForm,
  setOrderForm,
  handleOrderCreate,
  boms,
  showOrderMoveModal,
  setShowOrderMoveModal,
  handleOrderMove,
  handleProductionExcelUpload,
  downloadOrdersExcel,
  targetMonth,
  setTargetMonth
}: ProductionOrdersTabProps) {

  const fileInputRef = useRef<HTMLInputElement>(null)

  const STATUS_MAP: Record<string, string> = { PLANNED: '계획(대기)', IN_PROGRESS: '생산 중', COMPLETED: '완료' }
  const STATUS_COLOR: Record<string, string> = { 
    PLANNED: 'bg-gray-100 text-gray-600 dark:bg-neutral-800 dark:text-gray-400', 
    IN_PROGRESS: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 font-bold', 
    COMPLETED: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 font-bold' 
  }

  // 필터링
  const filteredOrders = orders.filter(o => {
    if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false
    if (orderWarehouseFilter !== 'all' && o.warehouse_id !== orderWarehouseFilter) return false
    return true
  })

  // 생산지시에 등장하는 창고들
  const orderWarehouses = Array.from(new Set(orders.map(o => o.warehouse_id).filter(Boolean)))
  const getWarehouseName = (id: string) => warehouses.find(w => w.id === id)?.name || id || '미지정'

  // 생산지시를 창고별로 그룹핑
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
      {/* 액션 컨트롤러 */}
      <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
        <button
          onClick={() => setShowOrderForm(true)}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-all shadow-md active:scale-[0.98]"
        >
          <Plus className="w-4 h-4" /> 생산지시 발령
        </button>
        <div className="flex gap-2">
          <input 
            type="file" 
            ref={fileInputRef} 
            className="hidden" 
            accept=".xlsx, .xls"
            onChange={handleProductionExcelUpload}
          />
          <button 
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 sm:flex-initial px-4 py-2 border border-gray-300 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-800 text-gray-700 dark:text-gray-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" /> 엑셀 등록
          </button>
          <button 
            onClick={downloadOrdersExcel}
            className="flex-1 sm:flex-initial px-4 py-2 border border-gray-300 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-800 text-gray-700 dark:text-gray-300 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition-colors"
          >
            <Download className="w-3.5 h-3.5" /> 엑셀 출력
          </button>
        </div>
      </div>

      {/* 필터 컨트롤 */}
      <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          {/* 월별 조회 (Month Picker) */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-500">조회 월:</span>
            <input 
              type="month" 
              value={targetMonth}
              onChange={(e) => setTargetMonth(e.target.value)}
              className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-500">상태:</span>
            {[{v:'all',l:'전체'},{v:'PLANNED',l:'계획'},{v:'IN_PROGRESS',l:'생산중'},{v:'COMPLETED',l:'완료'}].map(({v,l}) => (
              <button key={v} onClick={() => setOrderStatusFilter(v)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                  orderStatusFilter === v ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white dark:bg-neutral-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-neutral-700 hover:border-indigo-400'
                }`}>{l}</button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-gray-500">생산라인:</span>
            <select value={orderWarehouseFilter} onChange={e => setOrderWarehouseFilter(e.target.value)}
              className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent">
              <option value="all">전체 그룹별</option>
              {orderWarehouses.map(id => (
                <option key={id} value={id}>{getWarehouseName(id)}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="text-xs text-gray-400 font-medium">검색결과 {filteredOrders.length}건</div>
      </div>

      {/* 창고생산라인별 섹션 */}
      {filteredOrders.length === 0 ? (
        <div className="py-12 text-center text-gray-400">조건에 맞는 생산지시 내역이 없습니다.</div>
      ) : (
        Object.entries(grouped).map(([warehouseId, groupOrders]) => {
          const warehouseName = warehouseId === '__none__' ? '미지정' : getWarehouseName(warehouseId)
          const isExpanded = expandedOrderSections[warehouseId] !== false
          const inProgress = groupOrders.filter(o => o.status === 'IN_PROGRESS').length
          const planned = groupOrders.filter(o => o.status === 'PLANNED').length
          const completed = groupOrders.filter(o => o.status === 'COMPLETED').length
          return (
            <div key={warehouseId} className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
              <div 
                className="p-4 bg-gray-50/50 dark:bg-neutral-800/20 border-b border-gray-200 dark:border-neutral-800 flex items-center justify-between cursor-pointer"
                onClick={() => setExpandedOrderSections(prev => ({ ...prev, [warehouseId]: !isExpanded }))}
              >
                <div className="flex items-center gap-2">
                  <ChevronRight className={`w-4 h-4 text-gray-400 transition-transform ${isExpanded ? 'rotate-90' : ''}`} />
                  <span className="font-bold text-gray-900 dark:text-white text-base">{warehouseName} 생산라인</span>
                  <span className="text-xs text-gray-400 ml-1">총 {groupOrders.length}건</span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  {planned > 0 && <span className="bg-gray-100 dark:bg-neutral-800 px-2 py-0.5 rounded text-gray-600 font-medium">대기 {planned}</span>}
                  {inProgress > 0 && <span className="bg-blue-100 dark:bg-blue-900/30 px-2 py-0.5 rounded text-blue-700 dark:text-blue-400 font-bold animate-pulse">생산중 {inProgress}</span>}
                  {completed > 0 && <span className="bg-green-100 dark:bg-green-900/30 px-2 py-0.5 rounded text-green-700 dark:text-green-400 font-bold">완료 {completed}</span>}
                </div>
              </div>

              {isExpanded && (
                <div className="divide-y divide-gray-100 dark:divide-neutral-800">
                  {groupOrders.map(o => (
                    <div key={o.id} className="p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:bg-gray-50/50 dark:hover:bg-neutral-800/10 transition-colors">
                      <div className="space-y-1.5 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <strong className="text-gray-900 dark:text-white text-base">{o.product_name}</strong>
                          <span className={`text-[11px] px-2 py-0.5 rounded-full ${STATUS_COLOR[o.status] || ''}`}>{STATUS_MAP[o.status] || o.status}</span>
                          <span className="text-xs text-gray-400 font-mono">기안: {o.creator_name || '관리자'}</span>
                        </div>
                        <div className="flex items-center gap-4 text-xs text-gray-500 flex-wrap">
                          <span>계획수량: <strong className="text-gray-800 dark:text-neutral-200">{o.planned_qty}개</strong></span>
                          <span>목표완료일: <strong className="text-gray-850 dark:text-neutral-250">{o.planned_date}</strong></span>
                          {o.memo && <span className="text-neutral-400 italic">"{o.memo}"</span>}
                        </div>
                        
                        {/* 자재 목록 펼치기 */}
                        {o.required_materials && o.required_materials.length > 0 && (
                          <div className="mt-2 bg-gray-50 dark:bg-neutral-950 p-2.5 rounded-lg border border-gray-100 dark:border-neutral-850 max-w-lg">
                            <p className="text-[10px] font-bold text-gray-400 uppercase flex items-center gap-1 mb-1.5"><Layers className="w-3 h-3"/> 투입 소요 자재 목록</p>
                            <div className="grid grid-cols-2 gap-1.5">
                              {o.required_materials.map((m: any, i: number) => (
                                <div key={i} className="text-xs flex justify-between items-center p-1 bg-white dark:bg-neutral-900 rounded border border-gray-100 dark:border-neutral-800">
                                  <span className="text-gray-600 dark:text-gray-400">{m.name}</span>
                                  <span className="font-bold text-gray-850 dark:text-white">{m.required_qty} {m.unit}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* 상태 조작 컨트롤 */}
                      <div className="flex gap-2 w-full md:w-auto shrink-0 justify-end">
                        {o.status !== 'COMPLETED' && (
                          <button 
                            onClick={() => {
                              setShowOrderMoveModal({ id: o.id, current_warehouse: o.warehouse_id })
                            }}
                            className="px-3 py-2 border border-gray-200 dark:border-neutral-700 hover:bg-gray-100 dark:hover:bg-neutral-850 text-gray-600 dark:text-gray-300 rounded-lg text-xs font-bold flex items-center gap-1 transition-colors"
                            title="작업 창고 변경"
                          >
                            <ArrowRightLeft className="w-3.5 h-3.5" /> 라인 이동
                          </button>
                        )}
                        {o.status === 'PLANNED' && (
                          <button onClick={() => handleStatusChange(o, 'PLANNED')}
                            className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 dark:bg-indigo-950/40 dark:text-indigo-400 dark:hover:bg-indigo-900/30 rounded-lg text-xs font-bold flex items-center gap-1 transition-all">
                            <Play className="w-3.5 h-3.5"/> 생산 시작
                          </button>
                        )}
                        {o.status === 'IN_PROGRESS' && (
                          <button onClick={() => handleStatusChange(o, 'IN_PROGRESS')}
                            className="px-3 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 transition-all shadow shadow-green-500/10">
                            <CheckCircle className="w-3.5 h-3.5"/> 생산 완료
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

      {/* 생산지시 발령 모달 */}
      {showOrderForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b bg-gray-50/50 dark:bg-neutral-800/30 border-gray-100 dark:border-neutral-800">
              <h2 className="font-bold text-lg flex items-center gap-2"><Plus className="w-5 h-5 text-indigo-500"/> 생산지시 발령</h2>
              <button onClick={() => setShowOrderForm(false)} className="p-1 hover:bg-gray-200 dark:hover:bg-neutral-800 rounded-lg transition-colors"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <form onSubmit={handleOrderCreate} className="p-5 space-y-4">
              <div>
                <label className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">대상 창고 지정 *</label>
                <select required value={orderForm.warehouse_id} onChange={e => setOrderForm(f => ({ ...f, warehouse_id: e.target.value }))}
                  className="w-full px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-gray-50 dark:bg-neutral-800 focus:ring-2 focus:ring-indigo-500 outline-none cursor-pointer">
                  <option value="">-- 창고 선택 --</option>
                  {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
                <p className="text-xs text-gray-500 mt-1 pl-1">* 이 창고에서 자재가 출고되고 완성품이 입고됩니다.</p>
              </div>
              <div>
                <label className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">생산할 제품 (BOM 선택) *</label>
                <select required value={orderForm.bom_id} 
                  onChange={e => {
                    const selBom = boms.find(b => b.id === e.target.value)
                    setOrderForm(f => ({ ...f, bom_id: e.target.value, warehouse_id: selBom?.warehouse_id || f.warehouse_id }))
                  }}
                  className="w-full px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-white dark:bg-neutral-900 focus:ring-2 focus:ring-indigo-500 outline-none">
                  <option value="">BOM을 선택하세요</option>
                  {boms.map(b => <option key={b.id} value={b.id}>[{b.warehouse_name || '미지정'}] {b.product_name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">생산 수량 *</label>
                  <input required type="number" min="1" value={orderForm.qty} onChange={e => setOrderForm(f => ({ ...f, qty: e.target.value }))}
                    className="w-full px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-indigo-600" placeholder="예: 100" />
                </div>
                <div>
                  <label className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">완료 목표일 *</label>
                  <input required type="date" value={orderForm.planned_date} onChange={e => setOrderForm(f => ({ ...f, planned_date: e.target.value }))}
                    className="w-full px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none" />
                </div>
              </div>
              
              {orderForm.bom_id && (() => {
                const bom = boms.find(b => b.id === orderForm.bom_id)
                if (!bom || !orderForm.qty) return null
                return (
                  <div className="bg-blue-50 dark:bg-blue-900/20 rounded-xl p-4 border border-blue-100 dark:border-blue-800">
                    <p className="text-sm font-bold text-blue-800 dark:text-blue-300 mb-2 flex items-center gap-1">📊 필요 자재 역산 결과 ({orderForm.qty}개 기준)</p>
                    <div className="grid grid-cols-2 gap-2">
                      {bom.materials?.map((m: any, i: number) => (
                        <div key={i} className="text-xs bg-white dark:bg-neutral-800 px-2 py-1.5 rounded shadow-sm border border-blue-50 dark:border-neutral-700">
                          <span className="text-gray-500">{m.name}:</span> <strong className="text-gray-900 dark:text-white ml-1">{m.qty * Number(orderForm.qty)}{m.unit}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })()}

              <div className="flex gap-3 pt-4">
                <button type="button" onClick={() => setShowOrderForm(false)} className="flex-1 py-3 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50 transition-colors">취소</button>
                <button type="submit" className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md transition-all active:scale-[0.98]">지시 확정하기</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 생산지시 작업 창고 변경 모달 */}
      {showOrderMoveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-sm border border-gray-200 dark:border-neutral-800 overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b bg-gray-50/50 dark:bg-neutral-800/30 border-gray-100 dark:border-neutral-800">
              <h2 className="font-bold text-base flex items-center gap-2"><ArrowRightLeft className="w-4 h-4 text-indigo-500" /> 생산지시 소속라인 이동</h2>
              <button onClick={() => setShowOrderMoveModal(null)} className="p-1 hover:bg-gray-200 rounded-lg transition-colors"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-gray-500">이 생산 공정이 가동될 작업 창고(생산라인)를 변경하십시오.</p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto p-2 bg-gray-50 dark:bg-neutral-950 border rounded-xl">
                {warehouses.map(w => (
                  <label key={w.id} className={`flex items-center gap-2 p-2 hover:bg-gray-100 dark:hover:bg-neutral-850 rounded cursor-pointer ${showOrderMoveModal.current_warehouse === w.id ? 'bg-indigo-50/50 dark:bg-indigo-950/20 text-indigo-600 dark:text-indigo-400 font-bold' : ''}`}>
                    <input type="radio" className="w-4 h-4 text-indigo-600 rounded-full"
                      name="order-move-target"
                      checked={showOrderMoveModal.current_warehouse === w.id}
                      onChange={() => setShowOrderMoveModal({ id: showOrderMoveModal.id, current_warehouse: w.id })}
                    />
                    <span className="text-xs">{w.name}</span>
                  </label>
                ))}
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={() => setShowOrderMoveModal(null)} className="flex-1 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-50 transition-colors">취소</button>
                <button onClick={() => handleOrderMove(showOrderMoveModal.id, showOrderMoveModal.current_warehouse)} className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md">작업지 옮기기</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
