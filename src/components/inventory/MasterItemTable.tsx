"use client";

import React, { useState } from "react"
import { Item, Warehouse } from "@/hooks/useMasterItems"
import { Edit2, Trash2, Check, X, ArrowUp, ArrowDown, DollarSign } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext";

const formatCurrency = (val: number | string | null | undefined) => Number(val || 0).toLocaleString();

interface MasterItemTableProps {
  items: Item[]
  onEdit: (
    item: Item, name: string, sku: string, unit: string, safetyStock: number,
    price: number, packUnit?: string | null, packSize?: number | null
  ) => Promise<boolean>
  onDelete: (item: Item) => Promise<boolean>
}

export default function MasterItemTable({ items, onEdit, onDelete }: MasterItemTableProps) {
  const { t } = useLanguage();
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState("")
  const [editSkuCode, setEditSkuCode] = useState("")
  const [editUnit, setEditUnit] = useState("")
  const [editPackUnit, setEditPackUnit] = useState("")
  const [editPackSize, setEditPackSize] = useState<number | "">("")
  const [editSafetyStock, setEditSafetyStock] = useState<number>(10)
  const [editPrice, setEditPrice] = useState<number>(0)
  const [submitting, setSubmitting] = useState(false)
  const [sortColumn, setSortColumn] = useState<"item_name" | "sku_code" | "quantity" | "safety_stock" | "price">("item_name")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")

  const handleStartEdit = (item: Item) => {
    const itemWithPack = item as Item & { pack_unit?: string | null; pack_size?: number | null }
    setEditingId(item.id)
    setEditName(item.item_name)
    setEditSkuCode(item.sku_code)
    setEditUnit(item.unit || "")
    setEditSafetyStock(item.safety_stock ? Number(item.safety_stock) || 0 : 0)
    setEditPrice(item.price || 0)
    setEditPackUnit(itemWithPack.pack_unit || "")
    setEditPackSize(itemWithPack.pack_size ?? "")
  }

  const handleSaveEdit = async (item: Item) => {
    setSubmitting(true)
    const parsedPackSize = editPackSize === "" ? null : Number(editPackSize)
    const trimmedPackUnit = editPackUnit.trim() || null
    const success = await onEdit(
      item, editName.trim(), editSkuCode.trim(), editUnit, editSafetyStock,
      editPrice, trimmedPackUnit, parsedPackSize
    )
    setSubmitting(false)
    if (success) setEditingId(null)
  }

  const handleSort = (column: typeof sortColumn) => {
    if (sortColumn === column) setSortDirection(sortDirection === "asc" ? "desc" : "asc")
    else { setSortColumn(column); setSortDirection("asc"); }
  }

  const sortedItems = [...items].sort((a, b) => {
    let comparison = 0
    if (sortColumn === "price") {
      comparison = (a.price || 0) - (b.price || 0)
    } else if (sortColumn === "quantity" || sortColumn === "safety_stock") {
      const valA = a[sortColumn]
      const valB = b[sortColumn]
      if (valA == null || valB == null) comparison = 0
      else comparison = valA.localeCompare(valB)
    } else {
      const valA = a[sortColumn] || ""
      const valB = b[sortColumn] || ""
      comparison = valA.localeCompare(valB)
    }
    return sortDirection === "asc" ? comparison : -comparison
  })

  const SortIndicator = ({ column }: { column: typeof sortColumn }) => (
    sortColumn !== column ? null : sortDirection === "asc" ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />
  )

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500 font-semibold text-xs border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="p-4 pl-6 cursor-pointer" onClick={() => handleSort("item_name")}>
                <span className="flex items-center gap-1">{t('품목명')}<SortIndicator column="item_name" /></span>
              </th>
              <th className="p-4 cursor-pointer" onClick={() => handleSort("sku_code")}>
                <span className="flex items-center gap-1">{t('바코드 / SKU')}<SortIndicator column="sku_code" /></span>
              </th>
              <th className="p-4">{t('단위')}</th>
              <th className="p-4">{t('포장 단위')}</th>
              <th className="p-4 text-right">{t('입수량')}</th>
              <th className="p-4 cursor-pointer text-right" onClick={() => handleSort("quantity")}>
                <span className="flex items-center justify-end gap-1">{t('현재고 수량')}<SortIndicator column="quantity" /></span>
              </th>
              <th className="p-4 cursor-pointer text-right" onClick={() => handleSort("safety_stock")}>
                <span className="flex items-center justify-end gap-1">{t('안전 재고')}<SortIndicator column="safety_stock" /></span>
              </th>
              <th className="p-4 cursor-pointer text-right" onClick={() => handleSort("price")}>
                <span className="flex items-center justify-end gap-1">{t('단가 (원)')}<SortIndicator column="price" /></span>
              </th>
              <th className="p-4">{t('재고 상태')}</th>
              <th className="p-4">{t('소속 창고')}</th>
              <th className="p-4 pr-6 text-right">{t('관리')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {sortedItems.map(item => (
              <tr key={item.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/20 transition-colors">
                {editingId === item.id ? (
                  <>
                    <td className="p-4 pl-6">
                      <input type="text" disabled={submitting} value={editName} onChange={e => setEditName(e.target.value)} className="p-1 text-xs border rounded w-full dark:bg-neutral-850" />
                    </td>
                    <td className="p-4">
                      <input type="text" disabled={submitting} value={editSkuCode} onChange={e => setEditSkuCode(e.target.value)} className="p-1 text-xs border rounded w-full dark:bg-neutral-850 font-mono" />
                    </td>
                    <td className="p-4">
                      <select disabled={submitting} value={editUnit} onChange={e => setEditUnit(e.target.value)} className="p-1 text-xs border rounded w-16 dark:bg-neutral-850">
                        <option value={t('개')}>{t('개')}</option>
                        <option value="BOX">BOX</option>
                        <option value="kg">kg</option>
                        <option value="g">g</option>
                        <option value="L">L</option>
                        <option value="ml">ml</option>
                        <option value="m">m</option>
                        <option value="cm">cm</option>
                        <option value="set">set</option>
                      </select>
                    </td>
                    <td className="p-4">
                      <input type="text" disabled={submitting} placeholder={t('포장단위')} value={editPackUnit} onChange={e => setEditPackUnit(e.target.value)} className="p-1 text-xs border rounded w-16 dark:bg-neutral-850" />
                    </td>
                    <td className="p-4">
                      <input type="number" min={2} disabled={submitting} placeholder={t('입수량')} value={editPackSize} onChange={e => setEditPackSize(e.target.value === '' ? '' : Number(e.target.value))} className="p-1 text-xs border rounded w-16 text-right dark:bg-neutral-850 font-bold" />
                    </td>
                    <td className="p-4 text-right font-mono font-bold">{item.quantity ?? '-'}</td>
                    <td className="p-4">
                      <input type="number" disabled={submitting} value={editSafetyStock} onChange={e => setEditSafetyStock(Number(e.target.value) || 0)} className="p-1 text-xs border rounded w-16 text-right dark:bg-neutral-850 font-bold" />
                    </td>
                    <td className="p-4">
                      <input type="number" disabled={submitting} value={editPrice} onChange={e => setEditPrice(Number(e.target.value) || 0)} className="p-1 text-xs border rounded w-24 text-right dark:bg-neutral-850 font-mono font-bold" />
                    </td>
                    <td className="p-4">-</td>
                    <td className="p-4 text-neutral-500 text-xs">{item.listName ?? '-'}</td>
                    <td className="p-4 pr-6 text-right flex justify-end gap-1.5">
                      <button onClick={() => handleSaveEdit(item)} disabled={submitting} className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg"><Check className="w-4 h-4" /></button>
                      <button onClick={() => setEditingId(null)} disabled={submitting} className="p-1.5 text-neutral-400 hover:bg-neutral-100 rounded-lg"><X className="w-4 h-4" /></button>
                    </td>
                  </>
                ) : (
                  <>
                    <td className="p-4 pl-6 font-bold text-neutral-900 dark:text-white">{item.item_name}</td>
                    <td className="p-4 font-mono text-xs">{item.sku_code}</td>
                    <td className="p-4 text-neutral-500">{item.unit ?? '-'}</td>
                    <td className="p-4 text-neutral-500 text-xs">{(item as Item & { pack_unit?: string | null }).pack_unit || "-"}</td>
                    <td className="p-4 text-right font-mono text-neutral-500 text-xs">{(item as Item & { pack_size?: number | null }).pack_size || "-"}</td>
                    <td className="p-4 text-right font-mono font-bold text-neutral-800 dark:text-neutral-200">{item.quantity ?? '-'}</td>
                    <td className="p-4 text-right font-mono text-neutral-500">{item.safety_stock ?? '-'}</td>
                    <td className="p-4 text-right font-mono font-bold text-neutral-800 dark:text-neutral-200">{formatCurrency(item.price || 0)}</td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 rounded-full text-xs font-extrabold ${item.status === '정상' ? 'bg-green-100 text-green-700 dark:bg-green-950/30 dark:text-green-400' : item.status === '부족' ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/30 dark:text-amber-400' : item.status === '품절' ? 'bg-red-100 text-red-700 dark:bg-red-950/30 dark:text-red-400' : 'bg-neutral-100 text-neutral-500'}`}>{item.status ?? '-'}</span>
                    </td>
                    <td className="p-4 text-neutral-500 text-xs">{item.listName ?? '-'}</td>
                    <td className="p-4 pr-6 text-right flex justify-end gap-1.5">
                      <button onClick={() => handleStartEdit(item)} className="p-1.5 text-neutral-400 hover:text-blue-600 hover:bg-neutral-50 dark:hover:bg-neutral-800 rounded-lg"><Edit2 className="w-4 h-4" /></button>
                      <button onClick={() => onDelete(item)} className="p-1.5 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
