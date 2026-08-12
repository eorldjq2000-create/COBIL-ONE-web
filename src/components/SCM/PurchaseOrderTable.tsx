"use client";

import React, { useState, useEffect } from "react"
import { PurchaseOrder, POItem } from "@/hooks/usePurchaseOrders"
import { Eye, X, FileText, Check, Clock, Truck } from "lucide-react"
import { useAuth, RankWeight } from "@/contexts/AuthContext"
import { usePagination } from "@/hooks/usePagination"
import Pagination from "@/components/common/Pagination"
import { useLanguage } from "@/contexts/LanguageContext";
import { ParcelTrackingModal } from "@/components/common/ParcelTrackingModal";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";

interface PurchaseOrderTableProps {
  orders: PurchaseOrder[]
  searchTerm: string
  onGetItems: (poId: string) => Promise<POItem[]>
  onApprove: (po: PurchaseOrder) => Promise<boolean>
  onReserve?: (po: PurchaseOrder) => Promise<boolean>
}

export default function PurchaseOrderTable({ orders, searchTerm, onGetItems, onApprove, onReserve }: PurchaseOrderTableProps) {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = { appUser: null, ...useAuth() }
  const [selectedPO, setSelectedPO] = useState<PurchaseOrder | null>(null)
  const [items, setItems] = useState<POItem[]>([])
  const [loading, setLoading] = useState(false)
  const [processing, setProcessing] = useState<Record<string, boolean>>({})

  const [trackingItem, setTrackingItem] = useState<{ po: PurchaseOrder; item: POItem } | null>(null)
  const [warehouseLists, setWarehouseLists] = useState<{ id: string; list_name: string }[]>([])
  const [selectedWarehouseId, setSelectedWarehouseId] = useState('')

  useEffect(() => {
    if (!trackingItem || !appUser?.company_code) return
    const fetchWarehouses = async () => {
      try {
        const listsRef = collection(db, "Companies", appUser.company_code, "Lists")
        const listsSnap = await getDocs(listsRef)
        const warehouseData = listsSnap.docs.map(d => ({
          id: d.id,
          list_name: d.data().list_name || "이름 없음"
        }))
        setWarehouseLists(warehouseData)
      } catch (err) {
        console.error("Failed to fetch warehouses:", err)
      }
    }
    fetchWarehouses()
  }, [trackingItem, appUser?.company_code])

  const handleViewDetails = async (po: PurchaseOrder) => {
    setSelectedPO(po)
    setLoading(true)
    setItems([])
    const poItems = await onGetItems(po.id)
    setItems(poItems)
    setLoading(false)
  }

  const handleActionClick = async (po: PurchaseOrder, action: 'approve' | 'reserve') => {
    if (!appUser) return
    setProcessing(prev => ({ ...prev, [po.id]: true }))
    if (action === 'approve') await onApprove(po)
    if (action === 'reserve' && onReserve) await onReserve(po)
    setProcessing(prev => ({ ...prev, [po.id]: false }))
  }

  const filteredOrders = orders.filter(
    po => po.po_number.toLowerCase().includes(searchTerm.toLowerCase()) || 
          po.supplier_name.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const { paginatedData, currentPage, totalPages, totalCount, itemsPerPage, setCurrentPage, resetPage } = usePagination(filteredOrders, 20)

  React.useEffect(() => {
    resetPage()
  }, [searchTerm, resetPage])

  const renderStatusBadge = (po: PurchaseOrder) => {
    if (po.status === 'COMPLETED') return <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-green-100 text-green-700 dark:bg-green-950/30 dark:text-green-400">{t('입고 완료')}</span>
    if (po.status === 'PENDING_INBOUND') {
      const isProxyFinal = po.approval_line.length > 0 && po.approval_line[po.approval_line.length - 1].status === 'SKIPPED'
      const finalApprover = po.approval_line[po.approval_line.length - 1]?.actual_approver_name
      return (
        <div className="flex flex-col items-center gap-1">
          <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-amber-100 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400">{t('최종 결재 완료 (입고 대기)')}</span>
          {isProxyFinal && <span className="text-[10px] text-red-500 font-bold">{finalApprover} {t('직권 결재')}</span>}
        </div>
      )
    }
    if (po.status === 'PENDING_APPROVAL') {
      const currentStep = po.approval_line[po.current_step_index]
      if (!currentStep) return <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-neutral-100">{t('알 수 없음')}</span>
      
      const isMyTurn = currentStep.uid === appUser?.uid
      return (
        <div className="flex flex-col items-center gap-1">
          <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${isMyTurn ? 'bg-red-100 text-red-700 border border-red-200' : 'bg-blue-100 text-blue-700 dark:bg-blue-950/30 dark:text-blue-400'}`}>
            {isMyTurn ? "🔴 내 결재 대기 중" : `🔵 ${po.current_step_index + 1}차 ${currentStep.name} ${currentStep.rank} 대기`}
          </span>
        </div>
      )
    }
    return <span className="px-2.5 py-1 rounded-full text-xs font-extrabold bg-neutral-100 text-neutral-700">{t('취소됨')}</span>
  }

  const renderActionButtons = (po: PurchaseOrder) => {
    if (po.status !== 'PENDING_APPROVAL' || !appUser) return null
    if (po.created_by === appUser.uid) return <span className="text-[10px] text-neutral-400">{t('본인 기안')}</span>

    const currentStep = po.approval_line[po.current_step_index]
    const isMyTurn = currentStep?.uid === appUser.uid

    // Am I later in the approval line?
    const myFutureStep = po.approval_line.find((s, idx) => idx > po.current_step_index && s.uid === appUser.uid && s.status === 'PENDING')
    const hasReserved = myFutureStep?.is_auto_approved

    // Can I proxy/skip?
    const isBranchManager = (appUser.rank === '지점장' || RankWeight[appUser.rank || '사원'] >= 50) && appUser.branch === po.branch
    const isHQAdmin = RankWeight[appUser.rank || '사원'] >= 50 || appUser.role === 'master'
    const hoursPending = po.pending_since ? (Date.now() - new Date(po.pending_since).getTime()) / 3600000 : 0
    const canProxy = !isMyTurn && (hoursPending >= 24) // Simplified frontend check. Backend does the strict check.

    return (
      <div className="flex gap-1 justify-end flex-wrap">
        {isMyTurn && (
          <button onClick={() => handleActionClick(po, 'approve')} disabled={processing[po.id]} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1">
            <Check className="w-3.5 h-3.5" /> {t('승인')}</button>
        )}
        
        {myFutureStep && !hasReserved && onReserve && (
          <button onClick={() => handleActionClick(po, 'reserve')} disabled={processing[po.id]} className="bg-emerald-100 hover:bg-emerald-200 text-emerald-800 disabled:opacity-50 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> {t('결재 예약')}</button>
        )}
        
        {myFutureStep && hasReserved && (
          <span className="bg-emerald-600 text-white font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1 cursor-default opacity-80">
            {t('🟢 예약됨')}</span>
        )}

        {(isBranchManager || isHQAdmin || canProxy) && !isMyTurn && (
          <button onClick={() => handleActionClick(po, 'approve')} disabled={processing[po.id]} className="bg-amber-400 hover:bg-amber-500 text-amber-950 disabled:opacity-50 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1">
            {t('🟡 대리/직권 결재')}</button>
        )}
      </div>
    )
  }

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500 font-semibold text-xs border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="p-4 pl-6">{t('발주 번호')}</th>
              <th className="p-4">{t('기안자/공급처')}</th>
              <th className="p-4 text-right">{t('총액')}</th>
              <th className="p-4 text-center">{t('결재 상태')}</th>
              <th className="p-4 pr-6 text-right">{t('액션')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {paginatedData.map(po => (
              <tr key={po.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/20 transition-colors">
                <td className="p-4 pl-6 font-mono font-bold text-neutral-900 dark:text-white">{po.po_number}</td>
                <td className="p-4">
                  <div className="font-bold text-neutral-800 dark:text-neutral-200">{po.supplier_name}</div>
                  <div className="text-[10px] text-neutral-400">{t('기안자 UID:')}{po.created_by.substring(0,6)}</div>
                </td>
                <td className="p-4 text-right font-black text-blue-600 dark:text-blue-400 font-mono">
                  {formatCurrency(po.total_amount)}</td>
                <td className="p-4 text-center">
                  {renderStatusBadge(po)}
                </td>
                <td className="p-4 pr-6 text-right flex justify-end gap-2 items-center">
                  <button onClick={() => handleViewDetails(po)} className="p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors inline-flex items-center gap-1 font-semibold text-xs">
                    <Eye className="w-4 h-4" /> {t('보기')}</button>
                  {renderActionButtons(po)}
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

      {selectedPO && (
        <div className="fixed inset-0 bg-neutral-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-2xl w-full max-w-lg p-6 relative overflow-hidden animate-in zoom-in-95 duration-200">
            <button onClick={() => setSelectedPO(null)} className="absolute top-4 right-4 p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"><X className="w-5 h-5 text-neutral-400" /></button>

            <div className="flex items-center space-x-3 mb-6">
              <FileText className="w-6 h-6 text-blue-600" />
              <div>
                <h3 className="text-lg font-bold text-neutral-900 dark:text-white">{t('발주 기안 명세 상세')}</h3>
                <span className="text-xs text-neutral-400 font-mono">{selectedPO.po_number}</span>
              </div>
            </div>

            <div className="bg-neutral-50 dark:bg-neutral-800/20 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 mb-4">
              <h4 className="text-xs font-bold text-neutral-500 mb-2">{t('결재선 (진행 이력)')}</h4>
              <div className="flex gap-2 flex-wrap">
                {selectedPO.approval_line?.map((step, idx) => (
                  <div key={idx} className={`px-2 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 ${
                    step.status === 'APPROVED' ? 'bg-green-50 border-green-200 text-green-700' :
                    step.status === 'SKIPPED' ? 'bg-amber-50 border-amber-200 text-amber-700' :
                    'bg-neutral-50 border-neutral-200 text-neutral-500'
                  }`}>
                    {idx + 1}{t('차')}{step.name}
                    {step.status === 'APPROVED' && <Check className="w-3 h-3"/>}
                    {step.status === 'SKIPPED' && <span className="text-[10px]">{t('(대결/건너뜀)')}</span>}
                    {step.is_auto_approved && <span className="text-[10px] ml-1 bg-green-200 text-green-800 px-1 rounded">{t('예약')}</span>}
                  </div>
                ))}
                {(!selectedPO.approval_line || selectedPO.approval_line.length === 0) && <span className="text-xs text-neutral-400">{t('결재자 지정 없이 직권 상신된 건입니다.')}</span>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-6 text-sm">
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-neutral-100 dark:border-neutral-800">
                <span className="text-xs text-neutral-400 block mb-1">{t('공급처')}</span>
                <span className="font-bold text-neutral-900 dark:text-white">{selectedPO.supplier_name}</span>
              </div>
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-neutral-100 dark:border-neutral-800">
                <span className="text-xs text-neutral-400 block mb-1">{t('요구 기한')}</span>
                <span className="font-semibold text-neutral-700 dark:text-neutral-200">{selectedPO.request_date}</span>
              </div>
            </div>

            <div className="mb-6">
              <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3">{t('발주 상세 명세')}</h4>
              {loading ? (
                <div className="text-center py-4 text-xs text-neutral-500">{t('자재 내역 조회 중...')}</div>
              ) : (
                <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                  {items.map((item, idx) => (
                    <div key={idx} className="flex justify-between items-center p-3 bg-neutral-50 dark:bg-neutral-800/20 rounded-xl text-sm border border-neutral-100/50 dark:border-neutral-800">
                      <div>
                        <div className="font-bold text-neutral-800 dark:text-neutral-200">{item.item_name}</div>
                        <div className="text-[10px] text-neutral-400 font-mono">SKU: {item.sku_code}</div>
                        <div className="text-xs text-neutral-400">{t('수량:')}{item.qty}{t('개')}</div>
                      </div>
                      <div className="text-right flex flex-col items-end gap-1">
                        <div className="font-bold text-neutral-900 dark:text-white font-mono">{formatCurrency((item.qty * item.unit_price))}</div>
                        <div className="text-[10px] text-neutral-400 font-mono">{t('단가:')}{formatCurrency(item.unit_price)}</div>
                        {selectedPO.status === 'PENDING_INBOUND' && (
                          <button
                            onClick={() => setTrackingItem({ po: selectedPO, item })}
                            className="mt-1 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/60 font-bold px-2.5 py-1 rounded-lg text-xs flex items-center gap-1 border border-blue-200 dark:border-blue-800 transition-colors"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            {t('배송조회')}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedPO.memo && (
              <div className="p-3 bg-blue-50/30 dark:bg-blue-950/10 border border-blue-100/30 rounded-2xl text-xs text-neutral-500 dark:text-neutral-400 mb-6">
                <strong>{t('비고:')}</strong> {selectedPO.memo}
              </div>
            )}

            <div className="flex justify-between items-center border-t border-neutral-200 dark:border-neutral-800 pt-4">
              <div>
                <span className="text-xs text-neutral-400 block">{t('총 구매액')}</span>
                <span className="font-bold text-xl text-blue-600 dark:text-blue-400 font-mono">{formatCurrency(selectedPO.total_amount)}</span>
              </div>
              <button onClick={() => setSelectedPO(null)} className="py-3 px-6 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-xl font-bold transition-colors text-sm">{t('닫기')}</button>
            </div>
          </div>
        </div>
      )}

      {trackingItem && (
        <div className="fixed inset-0 bg-neutral-900/75 backdrop-blur-md z-[60] flex items-center justify-center p-4">
          {!selectedWarehouseId ? (
            <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-2xl w-full max-w-sm p-6 relative animate-in zoom-in-95 duration-200">
              <button
                onClick={() => setTrackingItem(null)}
                className="absolute top-4 right-4 p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
              >
                <X className="w-5 h-5 text-neutral-400" />
              </button>

              <div className="flex items-center space-x-3 mb-4">
                <Truck className="w-6 h-6 text-blue-600" />
                <div>
                  <h3 className="text-base font-bold text-neutral-900 dark:text-white">{t('입고 창고 선택')}</h3>
                  <span className="text-xs text-neutral-400">{trackingItem.item.item_name}</span>
                </div>
              </div>

              <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4">
                {t('입고 처리 시 자재가 추가될 창고를 먼저 선택하세요.')}
              </p>

              <select
                className="w-full bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl p-3 text-sm font-medium text-neutral-800 dark:text-neutral-200 mb-5 focus:outline-none focus:ring-2 focus:ring-blue-500"
                value={selectedWarehouseId}
                onChange={(e) => setSelectedWarehouseId(e.target.value)}
              >
                <option value="">-- {t('창고 선택')} --</option>
                {warehouseLists.map((wh) => (
                  <option key={wh.id} value={wh.id}>
                    {wh.list_name}
                  </option>
                ))}
              </select>

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => setTrackingItem(null)}
                  className="px-4 py-2 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-xl font-bold text-xs transition-colors"
                >
                  {t('취소')}
                </button>
              </div>
            </div>
          ) : (
            <ParcelTrackingModal
              poId={trackingItem.po.id}
              itemId={trackingItem.item.item_id || ''}
              company_code={appUser?.company_code}
              itemName={trackingItem.item.item_name}
              quantity={trackingItem.item.qty}
              warehouseId={selectedWarehouseId}
              onClose={() => {
                setTrackingItem(null);
                setSelectedWarehouseId('');
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}

