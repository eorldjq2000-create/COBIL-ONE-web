"use client"

import React from "react"
import { Search, ArrowUp, ArrowDown } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import ItemTableRow from "../ItemTableRow"
import type { Item } from "@/hooks/useItemTable"

interface ItemDesktopTableProps {
  paginatedItems: Item[]
  selectedItemIds: Set<string>
  setSelectedItemIds: (s: Set<string>) => void
  setLastSelectedId: (id: string) => void
  handleRowClick: (e: React.MouseEvent, itemId: string) => void
  sortColumn: keyof Item | null
  sortDirection: "asc" | "desc"
  handleSort: (col: any) => void
  folderType: "GENERAL" | "CONSUMABLE"
  folderId: string
  clients: { id: string; name: string }[]
  editingId: string | null
  editField: string | null
  editValue: string
  setEditValue: (v: string) => void
  inputRef: React.RefObject<HTMLInputElement | null>
  handleDoubleClick: (item: Item, field: any) => void
  handleSaveEdit: (item: Item, field: any, value: string) => void
  handleKeyDown: (e: React.KeyboardEvent, item: Item) => void
  setTransactionItem: (item: Item | null) => void
  setTransactionType: (type: "IN" | "OUT") => void
  setTxQty: (q: string) => void
  setTxMemo: (m: string) => void
  setOrderItem: (item: Item | null) => void
  setOrderQty: (q: string) => void
  setOrderClient: (c: string) => void
  setItemToDelete: (item: Item | null) => void
  setHistoryItem?: (item: Item | null) => void
}

export function ItemDesktopTable({
  paginatedItems,
  selectedItemIds,
  setSelectedItemIds,
  setLastSelectedId,
  handleRowClick,
  sortColumn,
  sortDirection,
  handleSort,
  folderType,
  folderId,
  clients,
  editingId,
  editField,
  editValue,
  setEditValue,
  inputRef,
  handleDoubleClick,
  handleSaveEdit,
  handleKeyDown,
  setTransactionItem,
  setTransactionType,
  setTxQty,
  setTxMemo,
  setOrderItem,
  setOrderQty,
  setOrderClient,
  setItemToDelete,
  setHistoryItem,
}: ItemDesktopTableProps) {
  const { t } = useLanguage()

  const SortIcon = ({ col }: { col: keyof Item | null }) => {
    if (sortColumn !== col) return <span className="ml-1 text-neutral-300 dark:text-neutral-600"><ArrowUp className="w-3 h-3 inline-block" /></span>
    return sortDirection === "asc"
      ? <ArrowUp className="w-3.5 h-3.5 inline-block ml-1 text-blue-500" />
      : <ArrowDown className="w-3.5 h-3.5 inline-block ml-1 text-blue-500" />
  }

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
      <div className="overflow-x-auto"><table className="w-full text-left text-sm whitespace-nowrap">
        <thead className="bg-neutral-50 dark:bg-neutral-900/80 sticky top-0 border-b border-neutral-200 dark:border-neutral-800 font-bold text-neutral-500">
          <tr>
            <th className="w-10 px-4 py-3 text-center">
              <input
                type="checkbox"
                checked={paginatedItems.length > 0 && paginatedItems.every(i => selectedItemIds.has(i.item_id))}
                onChange={(e) => {
                  const newSelected = new Set(selectedItemIds)
                  paginatedItems.forEach(i => {
                    if (e.target.checked) newSelected.add(i.item_id)
                    else newSelected.delete(i.item_id)
                  })
                  setSelectedItemIds(newSelected)
                }}
                className="w-5 h-5 text-blue-600 rounded border-neutral-300 focus:ring-blue-500 cursor-pointer"
              />
            </th>
            <th className="py-3 px-4 cursor-pointer" onClick={() => handleSort("item_name")}>{t('자재명')}<SortIcon col="item_name" /></th>
            <th className="py-3 px-4 text-right cursor-pointer" onClick={() => handleSort("price")}>{t('단가')}<SortIcon col="price" /></th>
            <th className="py-3 px-4 text-right">{t('inventory.plan.lead_time') || '리드타임'}</th>
            <th className="py-3 px-4 text-right">{t('inventory.plan.moq') || '최소발주'}</th>
            <th className="py-3 px-4 cursor-pointer" onClick={() => handleSort("sku_code")}>{t('바코드/SKU')}<SortIcon col="sku_code" /></th>
            <th className="py-3 px-4 cursor-pointer" onClick={() => handleSort("target_client")}>{t('주요 납품처')}<SortIcon col="target_client" /></th>
            {(folderType === "CONSUMABLE" || folderId === "all") && (
              <th className="py-3 px-4 cursor-pointer" onClick={() => handleSort("expiration_date")}>{t('유통기한')}<SortIcon col="expiration_date" /></th>
            )}
            <th className="py-3 px-4 cursor-pointer" onClick={() => handleSort("status")}>{t('상태')}<SortIcon col="status" /></th>
            <th className="py-3 px-4 text-center cursor-pointer" onClick={() => handleSort("quantity")}>{t('수량')}<SortIcon col="quantity" /></th>
            <th className="py-3 px-4 text-right cursor-pointer" onClick={() => handleSort("safety_stock")}>{t('안전재고')}<SortIcon col="safety_stock" /></th>
            <th className="py-3 px-4 text-center w-10">{t('액션')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {paginatedItems.length === 0 ? (
            <tr>
              <td colSpan={(folderType === "CONSUMABLE" || folderId === "all") ? 12 : 11} className="py-12 text-center text-neutral-500 dark:text-neutral-400">
                <div className="flex flex-col items-center gap-2">
                  <Search className="w-8 h-8 text-neutral-300 dark:text-neutral-600" />
                  <p>{t('표시할 자재가 없습니다.')}</p>
                </div>
              </td>
            </tr>
          ) : (
            paginatedItems.map((item, index) => (
              <ItemTableRow
                key={item.item_id}
                item={item}
                index={index}
                selectedItemIds={selectedItemIds}
                setSelectedItemIds={setSelectedItemIds}
                setLastSelectedId={setLastSelectedId}
                handleRowClick={handleRowClick}
                editingId={editingId}
                editField={editField}
                editValue={editValue}
                setEditValue={setEditValue}
                inputRef={inputRef}
                handleDoubleClick={handleDoubleClick}
                handleSaveEdit={handleSaveEdit}
                handleKeyDown={handleKeyDown}
                clients={clients}
                folderType={folderType}
                folderId={folderId}
                setTransactionItem={setTransactionItem}
                setTransactionType={setTransactionType}
                setTxQty={setTxQty}
                setTxMemo={setTxMemo}
                setOrderItem={setOrderItem}
                setOrderQty={setOrderQty}
                setOrderClient={setOrderClient}
                setItemToDelete={setItemToDelete}
                setHistoryItem={setHistoryItem}
              />
            ))
          )}
        </tbody>
      </table></div>
    </div>
  )
}
