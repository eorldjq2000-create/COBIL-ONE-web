"use client";

import React, { useState } from "react"
import { Warehouse } from "@/hooks/useMasterItems"
import { X } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext";

interface MasterItemFormProps {
  warehouses: Warehouse[]
  onAdd: (
    warehouseId: string,
    name: string,
    sku: string,
    unit: string,
    safetyStock: number,
    price: number,
    packUnit?: string | null,
    packSize?: number | null
  ) => Promise<boolean>
  onClose: () => void
}

export default function MasterItemForm({ warehouses, onAdd, onClose }: MasterItemFormProps) {
    const { t, formatCurrency } = useLanguage();
  const [name, setName] = useState("")
  const [sku, setSku] = useState("")
  const [unit, setUnit] = useState("개")
  const [safetyStock, setSafetyStock] = useState(10)
  const [packUnit, setPackUnit] = useState("")
  const [packSize, setPackSize] = useState<number | "">("")
  const [price, setPrice] = useState(0)
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id || "")
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    const parsedPackSize = packSize === "" ? null : Number(packSize)
    const trimmedPackUnit = packUnit.trim() || null
    const success = await onAdd(
      warehouseId,
      name.trim(),
      sku.trim(),
      unit,
      safetyStock,
      price,
      trimmedPackUnit,
      parsedPackSize
    )
    setSubmitting(false)
    if (success) {
      onClose()
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 mb-6 shadow-sm flex flex-col gap-4 animate-in slide-in-from-top-4 duration-200">
      <div className="flex justify-between items-center">
        <h3 className="font-bold text-lg text-neutral-800 dark:text-white">{t('새로운 품목 마스터 정보 기입')}</h3>
        <button type="button" onClick={onClose} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors">
          <X className="w-5 h-5 text-neutral-500" />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label htmlFor="masteritemform-select-1" className="block text-xs font-semibold text-neutral-500 mb-1">{t('소속 창고')}</label>
          <select id="masteritemform-select-1"
            value={warehouseId}
            disabled={submitting}
            onChange={e => setWarehouseId(e.target.value)}
            className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm"
          >
            {warehouses.map(wh => (
              <option key={wh.id} value={wh.id}>{wh.list_name}</option>
            ))}
          </select>
        </div>
        <div className="md:col-span-2 lg:col-span-1">
          <label htmlFor="masteritemform-input-2" className="block text-xs font-semibold text-neutral-500 mb-1">{t('품목명')}</label>
          <input id="masteritemform-input-2"
            type="text"
            required
            disabled={submitting}
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder={t('자재/품명 입력')}
            className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm"
          />
        </div>
        <div>
          <label htmlFor="masteritemform-input-3" className="block text-xs font-semibold text-neutral-500 mb-1">{t('바코드 / SKU')}</label>
          <input id="masteritemform-input-3"
            type="text"
            required
            disabled={submitting}
            value={sku}
            onChange={e => setSku(e.target.value)}
            placeholder={t('바코드 또는 SKU')}
            className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-mono"
          />
        </div>
        <div>
          <label htmlFor="masteritemform-input-4" className="block text-xs font-semibold text-neutral-500 mb-1">{t('단위')}</label>
          <input id="masteritemform-input-4"
            type="text"
            required
            disabled={submitting}
            value={unit}
            onChange={e => setUnit(e.target.value)}
            placeholder={t('개, Box, Roll 등')}
            className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm"
          />
        </div>
        <div>
          <label htmlFor="masteritemform-input-5" className="block text-xs font-semibold text-neutral-500 mb-1">{t('안전 재고 수량')}</label>
          <input id="masteritemform-input-5"
            type="number"
            required
            min={0}
            disabled={submitting}
            value={safetyStock}
            onChange={e => setSafetyStock(Number(e.target.value) || 0)}
            className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm text-right font-bold"
          />
        </div>
        <div>
          <label htmlFor="masteritemform-input-packunit" className="block text-xs font-semibold text-neutral-500 mb-1">{t('포장 단위')}</label>
          <input id="masteritemform-input-packunit"
            type="text"
            disabled={submitting}
            value={packUnit}
            onChange={e => setPackUnit(e.target.value)}
            placeholder={t('박스, 카톤 등')}
            className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm"
          />
        </div>
        <div>
          <label htmlFor="masteritemform-input-packsize" className="block text-xs font-semibold text-neutral-500 mb-1">{t('입수량')}</label>
          <input id="masteritemform-input-packsize"
            type="number"
            min={2}
            disabled={submitting}
            value={packSize}
            onChange={e => setPackSize(e.target.value === '' ? '' : Number(e.target.value))}
            placeholder={t('1박스당 수량')}
            className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm text-right font-bold"
          />
        </div>
      </div>

      <div className="flex justify-between items-center pt-2 border-t border-neutral-100 dark:border-neutral-800">
        <div>
          <label htmlFor="masteritemform-input-6" className="block text-xs font-semibold text-neutral-500 mb-0.5">{t('기초 기준 단가 (원)')}</label>
          <input id="masteritemform-input-6"
            type="number"
            min={0}
            disabled={submitting}
            value={price}
            onChange={e => setPrice(Number(e.target.value) || 0)}
            className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm w-44 font-mono font-bold text-right"
          />
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold px-6 py-3 rounded-xl text-sm transition-all"
        >
          {submitting ? "품목 추가 중..." : "품목 마스터 등록 확정"}
        </button>
      </div>
    </form>
  )
}
