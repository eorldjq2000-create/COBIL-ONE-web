"use client"

import React, { useState } from "react"
import { X, FileText, Check, Truck } from "lucide-react"
import { PurchaseOrder, POItem, usePurchaseOrders } from "@/hooks/usePurchaseOrders"
import { useLanguage } from "@/contexts/LanguageContext"
import ModalPortal from "@/components/common/ModalPortal"

interface PurchaseOrderDetailModalProps {
  selectedPO: PurchaseOrder | null
  setSelectedPO: (po: PurchaseOrder | null) => void
  loading: boolean
  items: POItem[]
  onOpenTracking: (item: POItem) => void
}

export default function PurchaseOrderDetailModal({
  selectedPO, setSelectedPO, loading, items, onOpenTracking,
}: PurchaseOrderDetailModalProps) {
  const { t, formatCurrency } = useLanguage()
  const { closePO, markPOPaid } = usePurchaseOrders()
  const [isClosing, setIsClosing] = useState(false)
  const [closeReason, setCloseReason] = useState("")
  const [actionLoading, setActionLoading] = useState(false)

  if (!selectedPO) return null
  const isPaid = selectedPO.payment_status === "PAID"
  const payBtnClass = isPaid
    ? 'bg-amber-100 hover:bg-amber-200 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-300'
    : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shadow-emerald-600/20'

  const handleConfirmClose = async () => {
    if (!selectedPO) return
    setActionLoading(true)
    const success = await closePO(selectedPO.id, closeReason)
    setActionLoading(false)
    if (success) {
      setSelectedPO({ ...selectedPO, status: "COMPLETED", closed_reason: closeReason })
      setIsClosing(false)
      setCloseReason("")
    }
  }

  const handleTogglePayment = async () => {
    if (!selectedPO) return
    setActionLoading(true)
    const nextPaid = !isPaid
    const success = await markPOPaid(selectedPO.id, nextPaid)
    setActionLoading(false)
    if (success) setSelectedPO({ ...selectedPO, payment_status: nextPaid ? "PAID" : "UNPAID" })
  }

  return (
    <ModalPortal>
      <div className="fixed inset-0 bg-neutral-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
        <div className="bg-white dark:bg-neutral-900 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-2xl w-full max-w-lg p-6 relative overflow-hidden animate-in zoom-in-95 duration-200">
          <button onClick={() => setSelectedPO(null)} className="absolute top-4 right-4 p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors">
            <X className="w-5 h-5 text-neutral-400" />
          </button>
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
                  {step.status === 'SKIPPED' && <span className="text-[10px]">{t('(대결/건너뜜)')}</span>}
                  {step.is_auto_approved && <span className="text-[10px] ml-1 bg-green-200 text-green-800 px-1 rounded">{t('예약')}</span>}
                </div>
              ))}
              {(!selectedPO.approval_line || selectedPO.approval_line.length === 0) && (
                <span className="text-xs text-neutral-400">{t('결재자 지정 없이 직권 상신된 건입니다.')}</span>
              )}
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
                {items.map((item, idx) => {
                  const orderQty = item.qty ?? (item as any).quantity ?? 0;
                  const recQty = item.received_qty ?? 0;
                  const remQty = Math.max(0, orderQty - recQty);
                  return (
                    <div key={idx} className="flex justify-between items-center p-3 bg-neutral-50 dark:bg-neutral-800/20 rounded-xl text-sm border border-neutral-100/50 dark:border-neutral-800">
                      <div>
                        <div className="font-bold text-neutral-800 dark:text-neutral-200">{item.item_name}</div>
                        <div className="text-[10px] text-neutral-400 font-mono">SKU: {item.sku_code}</div>
                        <div className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5 mt-0.5">
                          <span>{t('발주')}: {orderQty}{t('개')}</span>
                          <span>·</span>
                          <span className="text-blue-600 dark:text-blue-400 font-medium">{t('입고')}: {recQty}{t('개')}</span>
                          <span>·</span>
                          <span className={remQty > 0 ? "text-amber-600 dark:text-amber-400 font-semibold" : "text-neutral-400"}>
                            {t('잔량')}: {remQty}{t('개')}
                          </span>
                        </div>
                      </div>
                      <div className="text-right flex flex-col items-end gap-1">
                        <div className="font-bold text-neutral-900 dark:text-white font-mono">{formatCurrency((orderQty * item.unit_price))}</div>
                        <div className="text-[10px] text-neutral-400 font-mono">{t('단가:')}{formatCurrency(item.unit_price)}</div>
                        {(selectedPO.status === 'APPROVED' || selectedPO.status === 'PENDING_INBOUND') && (
                          <button onClick={() => onOpenTracking(item)} className="mt-1 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-400 hover:bg-blue-100 font-bold px-2.5 py-1 rounded-lg text-xs flex items-center gap-1 border border-blue-200 dark:border-blue-800 transition-colors">
                            <Truck className="w-3.5 h-3.5" />
                            {t('배송조회')}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          {selectedPO.closed_reason && (
            <div className="p-3 bg-purple-50/40 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-800 rounded-2xl text-xs text-purple-700 dark:text-purple-300 mb-4">
              <strong>{t('잔량 마감 사유:')}</strong> {selectedPO.closed_reason}
            </div>
          )}
          {selectedPO.memo && (
            <div className="p-3 bg-blue-50/30 dark:bg-blue-950/10 border border-blue-100/30 rounded-2xl text-xs text-neutral-500 dark:text-neutral-400 mb-6">
              <strong>{t('비고:')}</strong> {selectedPO.memo}
            </div>
          )}
          <div className="flex flex-col gap-3 border-t border-neutral-200 dark:border-neutral-800 pt-4">
            {isClosing && (
              <div className="p-3 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-neutral-200 dark:border-neutral-700 flex flex-col gap-2">
                <span className="text-xs font-bold text-neutral-600 dark:text-neutral-300">{t('마감 사유')}</span>
                <input
                  type="text" value={closeReason} maxLength={200}
                  onChange={(e) => setCloseReason(e.target.value)}
                  placeholder={t('마감 사유를 입력하세요 (최대 200자)')}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setIsClosing(false)} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-200">{t('취소')}</button>
                  <button type="button" disabled={actionLoading} onClick={handleConfirmClose} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white disabled:opacity-50">{t('확인')}</button>
                </div>
              </div>
            )}
            <div className="flex justify-between items-center">
              <div>
                <span className="text-xs text-neutral-400 block">{t('총 구매액')}</span>
                <span className="font-bold text-xl text-blue-600 dark:text-blue-400 font-mono">{formatCurrency(selectedPO.total_amount)}</span>
              </div>
              <div className="flex items-center gap-2">
                {(selectedPO.status === 'APPROVED' || selectedPO.status === 'PENDING_INBOUND') && !isClosing && (
                  <button type="button" onClick={() => setIsClosing(true)}
                    className="py-2 px-3 bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border border-purple-200 hover:bg-purple-100 rounded-xl font-bold text-xs">
                    {t('잔량 마감')}
                  </button>
                )}
                <button type="button" disabled={actionLoading} onClick={handleTogglePayment}
                  className={`py-2 px-3 rounded-xl font-bold transition-colors text-xs disabled:opacity-50 ${payBtnClass}`}>
                  {isPaid ? t('지급 취소') : t('지급 완료 표시')}
                </button>
                <button type="button" onClick={() => setSelectedPO(null)}
                  className="py-2 px-4 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-xl font-bold text-xs">
                  {t('닫기')}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  )
}
