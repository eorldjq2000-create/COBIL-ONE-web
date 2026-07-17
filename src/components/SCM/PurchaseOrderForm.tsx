import React, { useState } from "react"
import { Client, POItem } from "@/hooks/usePurchaseOrders"
import { Trash2, X } from "lucide-react"

interface PurchaseOrderFormProps {
  suppliers: Client[]
  onCreate: (supplierId: string, requestDate: string, memo: string, items: POItem[]) => Promise<boolean>
  onClose: () => void
}

export default function PurchaseOrderForm({ suppliers, onCreate, onClose }: PurchaseOrderFormProps) {
  const [selectedSupplierId, setSelectedSupplierId] = useState("")
  const [requestDate, setRequestDate] = useState("")
  const [memo, setMemo] = useState("")
  const [items, setItems] = useState<POItem[]>([{ item_name: "", sku_code: "", qty: 1, unit_price: 0 }])
  const [submitting, setSubmitting] = useState(false)

  const handleItemChange = (idx: number, field: keyof POItem, value: any) => {
    const updated = [...items]
    updated[idx] = {
      ...updated[idx],
      [field]: field === "item_name" || field === "sku_code" ? value : Number(value) || 0
    }
    setItems(updated)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    const success = await onCreate(selectedSupplierId, requestDate, memo, items)
    setSubmitting(false)
    if (success) {
      onClose()
    }
  }

  const totalAmount = items.reduce((sum, item) => sum + (item.qty * item.unit_price), 0)

  return (
    <form onSubmit={handleSubmit} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 mb-8 shadow-sm flex flex-col gap-5 animate-in slide-in-from-top-4 duration-200">
      <div className="flex justify-between items-center">
        <h3 className="font-bold text-lg text-neutral-800 dark:text-white">구매 발주 기안서 작성</h3>
        <button type="button" onClick={onClose} className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"><X className="w-5 h-5" /></button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-neutral-500 mb-1">납품 공급처 (Supplier)</label>
          <select required value={selectedSupplierId} disabled={submitting} onChange={e => setSelectedSupplierId(e.target.value)} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm">
            <option value="">공급처를 선택하세요</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{s.client_name}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-neutral-500 mb-1">발주 요구 기한</label>
          <input type="date" required value={requestDate} disabled={submitting} onChange={e => setRequestDate(e.target.value)} className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
        </div>
      </div>

      <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4">
        <div className="flex justify-between items-center mb-3">
          <h4 className="font-bold text-sm text-neutral-800 dark:text-white">구매 신청 품목 내역</h4>
          <button type="button" disabled={submitting} onClick={() => setItems([...items, { item_name: "", sku_code: "", qty: 1, unit_price: 0 }])} className="text-xs bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 px-3 py-1.5 rounded-lg font-semibold">품목 추가</button>
        </div>

        <div className="space-y-3">
          {items.map((item, idx) => (
            <div key={idx} className="flex flex-col md:flex-row gap-3 items-end">
              <div className="flex-1 w-full">
                <input type="text" required disabled={submitting} value={item.item_name} onChange={e => handleItemChange(idx, "item_name", e.target.value)} placeholder="자재명 입력" className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />
              </div>
              <div className="w-full md:w-44">
                <input type="text" required disabled={submitting} value={item.sku_code} onChange={e => handleItemChange(idx, "sku_code", e.target.value)} placeholder="SKU 코드" className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-mono" />
              </div>
              <div className="w-full md:w-28">
                <input type="number" required min={1} disabled={submitting} value={item.qty} onChange={e => handleItemChange(idx, "qty", e.target.value)} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-bold text-right" />
              </div>
              <div className="w-full md:w-36">
                <input type="number" required min={0} disabled={submitting} value={item.unit_price} onChange={e => handleItemChange(idx, "unit_price", e.target.value)} className="w-full p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm font-bold text-right" />
              </div>
              <div className="w-full md:w-40 p-2.5 bg-neutral-50 dark:bg-neutral-800/40 rounded-xl text-right text-sm font-mono font-bold text-neutral-700 dark:text-neutral-300">
                {(item.qty * item.unit_price).toLocaleString()}원
              </div>
              {items.length > 1 && (
                <button type="button" disabled={submitting} onClick={() => setItems(items.filter((_, i) => i !== idx))} className="p-3 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-xl"><Trash2 className="w-4.5 h-4.5" /></button>
              )}
            </div>
          ))}
        </div>
      </div>

      <input type="text" disabled={submitting} value={memo} onChange={e => setMemo(e.target.value)} placeholder="기안 의견 및 비고" className="w-full p-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm" />

      <div className="flex justify-between items-center border-t border-neutral-200 dark:border-neutral-800 pt-4">
        <div>
          <span className="text-xs text-neutral-400 block">총 예상 구매 예산</span>
          <span className="text-xl font-black text-blue-600 dark:text-blue-400 font-mono">{totalAmount.toLocaleString()}원</span>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="px-5 py-3 bg-neutral-100 dark:bg-neutral-800 rounded-xl text-sm font-bold">취소</button>
          <button type="submit" disabled={submitting} className="px-6 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold rounded-xl text-sm shadow-md">
            {submitting ? "기안서 상신 중..." : "발주 기안서 결재 상신"}
          </button>
        </div>
      </div>
    </form>
  )
}
