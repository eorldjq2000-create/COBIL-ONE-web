"use client"

import React from 'react'
import { Plus, X, ArrowRightLeft } from "lucide-react"
import GooDropdown from "@/components/ui/GooDropdown"
import { OrderFormType } from "@/hooks/useProduction"
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';

interface OrderFormProps {
  showOrderForm: boolean
  setShowOrderForm: (v: boolean) => void
  orderForm: OrderFormType
  setOrderForm: React.Dispatch<React.SetStateAction<OrderFormType>>
  handleOrderCreate: (e: React.FormEvent) => void
  warehouses: any[]
  boms: any[]
  showOrderMoveModal: { id: string, current_warehouse: string } | null
  setShowOrderMoveModal: (v: any) => void
  handleOrderMove: (orderId: string, warehouseId: string) => void
}

export default function OrderForm({
  showOrderForm,
  setShowOrderForm,
  orderForm,
  setOrderForm,
  handleOrderCreate,
  warehouses,
  boms,
  showOrderMoveModal,
  setShowOrderMoveModal,
  handleOrderMove
}: OrderFormProps) {
    const { t } = useLanguage();
  const warehouseOptions = [
    { label: '-- 창고 선택 --', value: '' },
    ...warehouses.map(w => ({ label: w.name, value: w.id }))
  ]

  const bomOptions = [
    { label: 'BOM을 선택하세요', value: '' },
    ...boms.map(b => ({ label: `[${b.warehouse_name || '미지정'}] ${b.product_name}`, value: b.id }))
  ]

  const [isSubmitting, setIsSubmitting] = React.useState(false)

  const onSubmit = async (e: React.FormEvent) => {
    if (isSubmitting) return
    setIsSubmitting(true)
    try {
      await handleOrderCreate(e)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      {/* 생산지시 발령 모달 */}
      {showOrderForm && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b bg-gray-50/50 dark:bg-neutral-800/30 border-gray-100 dark:border-neutral-800">
              <h2 className="font-bold text-lg flex items-center gap-2"><Plus className="w-5 h-5 text-indigo-500"/> {t('생산지시 발령')}</h2>
              <button onClick={() => setShowOrderForm(false)} className="p-1 hover:bg-gray-200 dark:hover:bg-neutral-800 rounded-lg transition-colors"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <form onSubmit={onSubmit} className="p-5 space-y-4">
              <div>
                <span className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">{t('대상 창고 지정 *')}</span>
                <GooDropdown 
                  options={warehouseOptions}
                  value={orderForm.warehouse_id}
                  onChange={(val) => setOrderForm(f => ({ ...f, warehouse_id: val }))}
                  placeholder={t('창고 선택...')}
                />
                <p className="text-xs text-gray-500 mt-1 pl-1">{t('* 이 창고에서 자재가 출고되고 완성품이 입고됩니다.')}</p>
              </div>
              <div>
                <span className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">{t('생산할 제품 (BOM 선택) *')}</span>
                <GooDropdown 
                  options={bomOptions}
                  value={orderForm.bom_id}
                  onChange={(val) => {
                    const selBom = boms.find(b => b.id === val)
                    setOrderForm(f => ({ ...f, bom_id: val, warehouse_id: f.warehouse_id || selBom?.warehouse_id || "" }))
                  }}
                  placeholder={t('BOM을 선택하세요')}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="orderform-qty" className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">{t('생산 수량 *')}</label>
                  <input id="orderform-qty" required type="number" min="1" value={orderForm.qty} onChange={e => setOrderForm(f => ({ ...f, qty: e.target.value }))} className="w-full px-3 py-2.5 border rounded-xl text-sm font-bold text-indigo-600 outline-none bg-transparent" placeholder={t('예: 100')} />
                </div>
                <div>
                  <label htmlFor="orderform-planned-date" className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">{t('완료 목표일 *')}</label>
                  <input id="orderform-planned-date" required type="date" value={orderForm.planned_date} onChange={e => setOrderForm(f => ({ ...f, planned_date: e.target.value }))} className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none bg-transparent" />
                </div>
              </div>
              
              {orderForm.bom_id && (() => {
                const bom = boms.find(b => b.id === orderForm.bom_id)
                if (!bom || !orderForm.qty) return null
                return (
                  <div className="bg-blue-50 dark:bg-blue-900/20 rounded-xl p-4 border border-blue-100">
                    <p className="text-sm font-bold text-blue-800 dark:text-blue-300 mb-2 flex items-center gap-1">{t('📊 필요 자재 역산 결과 (')}{orderForm.qty}{t('개 기준)')}</p>
                    <div className="grid grid-cols-2 gap-2">
                      {bom.materials?.map((m: any, i: number) => (
                        <div key={i} className="text-xs bg-white dark:bg-neutral-800 px-2 py-1.5 rounded shadow-sm border border-blue-50">
                          <span className="text-gray-500">{m.name}:</span> <strong className="text-gray-900 dark:text-white ml-1">{m.qty * Number(orderForm.qty)}{m.unit}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })()}

              <div className="flex gap-3 pt-4">
                <button type="button" onClick={() => setShowOrderForm(false)} className="flex-1 py-3 border rounded-xl text-sm font-bold text-gray-600">{t('취소')}</button>
                <button type="submit" disabled={isSubmitting} className="flex-1 py-3 bg-indigo-600 disabled:opacity-50 text-white rounded-xl text-sm font-bold shadow-md cursor-pointer">{isSubmitting ? t('처리 중...') : t('지시 확정하기')}</button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* 생산지시 작업 창고 변경 모달 */}
      {showOrderMoveModal && (
        <ModalPortal>
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-sm border border-gray-200 overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b bg-gray-50/50">
              <h2 className="font-bold text-base flex items-center gap-2"><ArrowRightLeft className="w-4 h-4 text-indigo-500" /> {t('생산지시 소속라인 이동')}</h2>
              <button onClick={() => setShowOrderMoveModal(null)} className="p-1 hover:bg-gray-200 rounded-lg"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <div className="p-5 space-y-4">
              <div className="space-y-1.5 max-h-48 overflow-y-auto p-2 bg-gray-50 border rounded-xl">
                {warehouses.map(w => (
                  <label key={w.id} className={`flex items-center gap-2 p-2 hover:bg-gray-100 rounded cursor-pointer ${showOrderMoveModal.current_warehouse === w.id ? 'bg-indigo-50/50 text-indigo-600 font-bold' : ''}`}>
                    <input type="radio" className="w-4 h-4 text-indigo-600 rounded-full" name="order-move-target" checked={showOrderMoveModal.current_warehouse === w.id}
                      onChange={() => setShowOrderMoveModal({ id: showOrderMoveModal.id, current_warehouse: w.id })} />
                    <span className="text-xs">{w.name}</span>
                  </label>
                ))}
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={() => setShowOrderMoveModal(null)} className="flex-1 py-2.5 border rounded-xl text-xs font-bold text-gray-600">{t('취소')}</button>
                <button onClick={() => handleOrderMove(showOrderMoveModal.id, showOrderMoveModal.current_warehouse)} className="flex-1 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-bold">{t('작업지 옮기기')}</button>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </>
  )
}
