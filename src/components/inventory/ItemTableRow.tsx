"use client"

import React from "react"
import { Item } from "@/hooks/useItemTable"
import { Plus, Minus, FileCheck, Trash2, Edit2 } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"

interface ItemTableRowProps {
  item: Item
  index: number
  selectedItemIds: Set<string>
  setSelectedItemIds: (s: Set<string>) => void
  setLastSelectedId: (id: string) => void
  handleRowClick: (e: React.MouseEvent, itemId: string) => void
  editingId: string | null
  editField: string | null
  editValue: string
  setEditValue: (v: string) => void
  inputRef: React.RefObject<HTMLInputElement | null>
  handleDoubleClick: (item: Item, field: string) => void
  handleSaveEdit: (item: Item, field: string, value: string) => void
  handleKeyDown: (e: React.KeyboardEvent, item: Item) => void
  clients: { id: string, name: string }[]
  folderType: "GENERAL" | "CONSUMABLE"
  folderId: string
  setTransactionItem: (item: Item | null) => void
  setTransactionType: (type: "IN" | "OUT") => void
  setTxQty: (q: string) => void
  setTxMemo: (m: string) => void
  setOrderItem: (item: Item | null) => void
  setOrderQty: (q: string) => void
  setOrderClient: (c: string) => void
  setItemToDelete: (item: Item | null) => void
}

export default function ItemTableRow({
  item,
  index,
  selectedItemIds,
  setSelectedItemIds,
  setLastSelectedId,
  handleRowClick,
  editingId,
  editField,
  editValue,
  setEditValue,
  inputRef,
  handleDoubleClick,
  handleSaveEdit,
  handleKeyDown,
  clients,
  folderType,
  folderId,
  setTransactionItem,
  setTransactionType,
  setTxQty,
  setTxMemo,
  setOrderItem,
  setOrderQty,
  setOrderClient,
  setItemToDelete
}: ItemTableRowProps) {
  const { t, formatCurrency } = useLanguage()

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "GOOD":
        return <span className="px-2 py-0.5 text-xs font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 rounded-lg">{t('정상')}</span>
      case "WARNING":
        return <span className="px-2 py-0.5 text-xs font-bold text-amber-600 bg-amber-50 dark:bg-amber-950/40 rounded-lg">{t('부족')}</span>
      case "OUT_OF_STOCK":
        return <span className="px-2 py-0.5 text-xs font-bold text-red-600 bg-red-50 dark:bg-red-950/40 rounded-lg">{t('품절')}</span>
      default:
        return null
    }
  }

  return (
    <tr
      onClick={(e) => handleRowClick(e, item.item_id)}
      className={`transition-colors group cursor-grab active:cursor-grabbing ${
        selectedItemIds.has(item.item_id) 
          ? 'bg-blue-50/85 dark:bg-blue-900/20' 
          : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
      }`}
    >
      <td className="px-4 py-3 text-center" onClick={e => e.stopPropagation()}>
        <input
          type="checkbox"
          checked={selectedItemIds.has(item.item_id)}
          onChange={(e) => {
            const newSelected = new Set(selectedItemIds)
            if (e.target.checked) newSelected.add(item.item_id)
            else newSelected.delete(item.item_id)
            setSelectedItemIds(newSelected)
            setLastSelectedId(item.item_id)
          }}
          className="w-5 h-5 text-blue-600 rounded border-neutral-300 focus:ring-blue-500 cursor-pointer"
        />
      </td>
      <td className="py-3 px-4">
        <div className="font-bold text-neutral-900 dark:text-neutral-100">{item.item_name}</div>
      </td>
      <td
        className="py-3 px-4 text-right cursor-pointer"
        onClick={e => e.stopPropagation()}
        onDoubleClick={() => handleDoubleClick(item, "price")}
      >
        {editingId === item.item_id && editField === "price" ? (
          <input
            ref={inputRef}
            type="number"
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onBlur={() => handleSaveEdit(item, "price", editValue)}
            onKeyDown={e => handleKeyDown(e, item)}
            className="w-20 p-1 text-right border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 focus:outline-none"
          />
        ) : (
          <div className="flex items-center justify-end gap-1 text-neutral-600 dark:text-neutral-400 group-hover:text-blue-500">
            <span className="text-xs text-neutral-400 group-hover:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
            {item.price ? `${formatCurrency(item.price)}` : "-"}
          </div>
        )}
      </td>
      <td
        className="py-3 px-4 text-neutral-500 font-mono text-xs cursor-pointer group/sku"
        onClick={e => e.stopPropagation()}
        onDoubleClick={() => handleDoubleClick(item, "sku_code")}
      >
        {editingId === item.item_id && editField === "sku_code" ? (
          <input
            ref={inputRef}
            type="text"
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onBlur={() => handleSaveEdit(item, "sku_code", editValue)}
            onKeyDown={e => handleKeyDown(e, item)}
            className="w-24 p-1 border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 focus:outline-none"
          />
        ) : (
          <div className="flex items-center gap-1 group-hover/sku:text-blue-500">
            <span className="text-[10px] text-neutral-400 group-hover/sku:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
            {item.sku_code || "-"}
          </div>
        )}
      </td>
      <td
        className="py-3 px-4 text-neutral-600 dark:text-neutral-400 text-sm cursor-pointer group/client"
        onClick={e => e.stopPropagation()}
        onDoubleClick={() => handleDoubleClick(item, "target_client")}
      >
        {editingId === item.item_id && editField === "target_client" ? (
          <select
            ref={inputRef as any}
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onBlur={() => handleSaveEdit(item, "target_client", editValue)}
            className="w-32 p-1 border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 focus:outline-none"
          >
            <option value="">{t('거래처 선택 (없음)')}</option>
            {clients.map(c => (
              <option key={c.id} value={c.name}>{c.name}</option>
            ))}
          </select>
        ) : (
          <div className="flex items-center gap-1 group-hover/client:text-blue-500">
            <span className="text-xs text-neutral-400 group-hover/client:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
            {item.target_client || "-"}
          </div>
        )}
      </td>
      {(folderType === "CONSUMABLE" || folderId === "all") && (
        <td
          className="py-3 px-4 text-neutral-500 text-xs cursor-pointer group/exp"
          onClick={e => e.stopPropagation()}
          onDoubleClick={() => handleDoubleClick(item, "expiration_date")}
        >
          {editingId === item.item_id && editField === "expiration_date" ? (
            <input
              ref={inputRef}
              type="date"
              value={editValue}
              onChange={e => setEditValue(e.target.value)}
              onBlur={() => handleSaveEdit(item, "expiration_date", editValue)}
              onKeyDown={e => handleKeyDown(e, item)}
              className="p-1 border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 focus:outline-none"
            />
          ) : (
            <div className="flex items-center gap-1 group-hover/exp:text-blue-500">
              <span className="text-[10px] text-neutral-400 group-hover/exp:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
              {item.expiration_date || "-"}
            </div>
          )}
        </td>
      )}
      <td className="py-3 px-4 font-bold text-center">
        {getStatusBadge(item.status)}
      </td>
      <td
        className="py-3 px-4 text-center cursor-pointer group/qty"
        onClick={e => e.stopPropagation()}
        onDoubleClick={() => handleDoubleClick(item, "quantity")}
      >
        {editingId === item.item_id && editField === "quantity" ? (
          <input
            ref={inputRef}
            type="number"
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onBlur={() => handleSaveEdit(item, "quantity", editValue)}
            onKeyDown={e => handleKeyDown(e, item)}
            className="w-16 p-1 text-center border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 focus:outline-none font-bold"
          />
        ) : (
          <div className="inline-flex items-center gap-1 font-extrabold text-neutral-900 dark:text-neutral-100 group-hover/qty:text-blue-500">
            <span>{item.quantity} {item.unit || "개"}</span>
            <span className="text-xs font-normal text-neutral-400 opacity-0 group-hover/qty:opacity-100 transition-opacity"><Edit2 className="w-3 h-3" /></span>
          </div>
        )}
      </td>
      <td
        className="py-3 px-4 text-right cursor-pointer group/safety"
        onClick={e => e.stopPropagation()}
        onDoubleClick={() => handleDoubleClick(item, "safety_stock")}
      >
        {editingId === item.item_id && editField === "safety_stock" ? (
          <input
            ref={inputRef}
            type="number"
            value={editValue}
            onChange={e => setEditValue(e.target.value)}
            onBlur={() => handleSaveEdit(item, "safety_stock", editValue)}
            onKeyDown={e => handleKeyDown(e, item)}
            className="w-16 p-1 text-right border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 focus:outline-none"
          />
        ) : (
          <div className="flex items-center justify-end gap-1 text-neutral-500 dark:text-neutral-400 group-hover/safety:text-blue-500">
            <span className="text-xs text-neutral-400 group-hover/safety:opacity-100 opacity-0 transition-opacity"><Edit2 className="w-3 h-3" /></span>
            {item.safety_stock} {item.unit || "개"}
          </div>
        )}
      </td>
      <td className="py-3 px-4 text-center" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-center gap-1">
          <button
            onClick={() => { setTransactionItem(item); setTransactionType("OUT"); setTxQty(""); setTxMemo(""); }}
            className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded transition-colors"
            title={t('출고')}
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            onClick={() => { setTransactionItem(item); setTransactionType("IN"); setTxQty(""); setTxMemo(""); }}
            className="p-1 text-green-500 hover:bg-green-50 dark:hover:bg-green-950/40 rounded transition-colors"
            title={t('입고')}
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            onClick={() => { setOrderItem(item); setOrderQty(""); setOrderClient(item.target_client || ""); }}
            className="p-1 text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded transition-colors"
            title={t('발주 상신')}
          >
            <FileCheck className="w-4 h-4" />
          </button>
          <button
            onClick={() => setItemToDelete(item)}
            className="p-1 text-neutral-400 hover:text-red-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded transition-colors"
            title={t('삭제')}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </td>
    </tr>
  )
}
