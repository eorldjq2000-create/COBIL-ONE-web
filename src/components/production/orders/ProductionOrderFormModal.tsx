"use client"

import React from "react"
import { Plus, X } from "lucide-react"
import { OrderFormType } from "@/hooks/useProduction"
import ModalPortal from '@/components/common/ModalPortal'
import { useLanguage } from "@/contexts/LanguageContext"

interface ProductionOrderFormModalProps {
  showOrderForm: boolean
  setShowOrderForm: (v: boolean) => void
  orderForm: OrderFormType
  setOrderForm: React.Dispatch<React.SetStateAction<OrderFormType>>
  handleOrderCreate: (e: React.FormEvent) => void
  warehouses: any[]
  boms: any[]
}

export default function ProductionOrderFormModal({
  showOrderForm,
  setShowOrderForm,
  orderForm,
  setOrderForm,
  handleOrderCreate,
  warehouses,
  boms,
}: ProductionOrderFormModalProps) {
  const { t } = useLanguage()
  if (!showOrderForm) return null

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b bg-gray-50/50 dark:bg-neutral-800/30 border-gray-100 dark:border-neutral-800">
          <h2 className="font-bold text-lg flex items-center gap-2">
            <Plus className="w-5 h-5 text-indigo-500" /> {t('생산지시 발령')}
          </h2>
          <button
            onClick={() => setShowOrderForm(false)}
            className="p-1 hover:bg-gray-200 dark:hover:bg-neutral-800 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>
        <form onSubmit={handleOrderCreate} className="p-5 space-y-4">
          <div>
            <label htmlFor="productionorderformmodal-select-1" className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">
              {t('대상 창고 지정 *')}
            </label>
            <select id="productionorderformmodal-select-1"
              required
              value={orderForm.warehouse_id}
              onChange={(e) => setOrderForm((f) => ({ ...f, warehouse_id: e.target.value }))}
              className="w-full px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-gray-50 dark:bg-neutral-800 focus:ring-2 focus:ring-indigo-500 outline-none cursor-pointer"
            >
              <option value="">{t('-- 창고 선택 --')}</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-gray-500 mt-1 pl-1">
              {t('* 이 창고에서 자재가 출고되고 완성품이 입고됩니다.')}
            </p>
          </div>
          <div>
            <label htmlFor="productionorderformmodal-bom-2" className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">
              {t('생산할 제품 (BOM 선택) *')}
            </label>
            <select id="productionorderformmodal-bom-2"
              required
              value={orderForm.bom_id}
              onChange={(e) => {
                const selBom = boms.find((b) => b.id === e.target.value)
                setOrderForm((f) => ({
                  ...f,
                  bom_id: e.target.value,
                  warehouse_id: selBom?.warehouse_id || f.warehouse_id,
                }))
              }}
              className="w-full px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-white dark:bg-neutral-900 focus:ring-2 focus:ring-indigo-500 outline-none"
            >
              <option value="">{t('BOM을 선택하세요')}</option>
              {boms.map((b) => (
                <option key={b.id} value={b.id}>
                  [{b.warehouse_name || t("미지정")}] {b.product_name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="productionorderformmodal-input-3" className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">
                {t('생산 수량 *')}
              </label>
              <input id="productionorderformmodal-input-3"
                required
                type="number"
                min="1"
                value={orderForm.qty}
                onChange={(e) => setOrderForm((f) => ({ ...f, qty: e.target.value }))}
                className="w-full px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-indigo-600"
                placeholder={t('예: 100')}
              />
            </div>
            <div>
              <label htmlFor="productionorderformmodal-input-4" className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1 block">
                {t('완료 목표일 *')}
              </label>
              <input id="productionorderformmodal-input-4"
                required
                type="date"
                value={orderForm.planned_date}
                onChange={(e) => setOrderForm((f) => ({ ...f, planned_date: e.target.value }))}
                className="w-full px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            </div>
          </div>

          {orderForm.bom_id &&
            (() => {
              const bom = boms.find((b) => b.id === orderForm.bom_id)
              if (!bom || !orderForm.qty) return null
              return (
                <div className="bg-blue-50 dark:bg-blue-900/20 rounded-xl p-4 border border-blue-100 dark:border-blue-800">
                  <p className="text-sm font-bold text-blue-800 dark:text-blue-300 mb-2 flex items-center gap-1">
                    {t('📊 필요 자재 역산 결과 ({qty}개 기준)').replace('{qty}', String(orderForm.qty))}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {bom.materials?.map((m: any, i: number) => (
                      <div
                        key={i}
                        className="text-xs bg-white dark:bg-neutral-800 px-2 py-1.5 rounded shadow-sm border border-blue-50 dark:border-neutral-700"
                      >
                        <span className="text-gray-500">{m.name}:</span>{" "}
                        <strong className="text-gray-900 dark:text-white ml-1">
                          {m.qty * Number(orderForm.qty)}
                          {m.unit}
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })()}

          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={() => setShowOrderForm(false)}
              className="flex-1 py-3 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50 transition-colors"
            >
              {t('취소')}
            </button>
            <button
              type="submit"
              className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md transition-all active:scale-[0.98]"
            >
              {t('지시 확정하기')}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  )
}
