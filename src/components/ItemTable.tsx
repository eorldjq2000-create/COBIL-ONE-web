"use client"

import { useEffect, useState } from "react"
import { useItemTable, Item } from "@/hooks/useItemTable"
import AddItemForm from "./inventory/AddItemForm"
import MoveItemsModal from "./inventory/MoveItemsModal"
import { Search, Plus, Save, X, Edit2, Wrench, Trash2, Minus, FileCheck, ArrowUp, ArrowDown, Printer, FolderClosed, CreditCard, AlertTriangle } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/contexts/AuthContext"
import { printItems } from "@/lib/printUtils"
import { getPlanLimits } from "@/lib/planLimits"
import { collection, query, getDocs } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useLanguage } from "@/contexts/LanguageContext";
import { useDesignMode } from "@/contexts/DesignModeContext";
import LiquidGlassCard from "./common/LiquidGlassCard";

interface ItemTableProps {
  listId: string
  folderId: string
  folderType?: "GENERAL" | "CONSUMABLE"
  folders?: { folder_id: string, folder_name: string, folder_type?: "GENERAL" | "CONSUMABLE" }[]
}

export default function ItemTable({ listId, folderId, folderType = "GENERAL", folders }: ItemTableProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { isLiquidGlassActive } = useDesignMode();
  
  const {
    items,
    loading,
    searchQuery,
    setSearchQuery,
    indexError,
    editingId,
    setEditingId,
    editField,
    setEditField,
    editValue,
    setEditValue,
    inputRef,
    isAdding,
    setIsAdding,
    isAddingItem,
    newItem,
    setNewItem,
    isSubmittingTx,
    isSubmittingOrder,
    itemToDelete,
    setItemToDelete,
    isMoveModalOpen,
    setIsMoveModalOpen,
    selectedItemIds,
    setSelectedItemIds,
    lastSelectedId,
    setLastSelectedId,
    currentPage,
    setCurrentPage,
    sortColumn,
    sortDirection,
    handleSort,
    paginatedItems,
    totalPages,
    companyCode,
    handleSaveEdit,
    handleSaveQuantityAndUnit,
    handleAddNewItem,
    handleDeleteItem,
    handleMoveItems,
    handleTransactionSubmit,
    handleOrderSubmit,
  } = useItemTable(listId, folderId)

  // Local state for modals in UI
  const [clients, setClients] = useState<{ id: string; name: string }[]>([])
  const [editUnitValue, setEditUnitValue] = useState<string>("")
  
  // Transaction Modal state
  const [transactionItem, setTransactionItem] = useState<Item | null>(null)
  const [transactionType, setTransactionType] = useState<"IN" | "OUT" | null>(null)
  const [txQty, setTxQty] = useState("")
  const [txMemo, setTxMemo] = useState("")

  // Order Modal state
  const [orderItem, setOrderItem] = useState<Item | null>(null)
  const [orderQty, setOrderQty] = useState("")
  const [orderClient, setOrderClient] = useState("")

  // Load clients
  useEffect(() => {
    if (!companyCode) return
    const fetchClients = async () => {
      try {
        const snap = await getDocs(query(collection(db, "Companies", companyCode, "Clients")))
        const data = snap.docs.map(doc => ({ id: doc.id, name: doc.data().client_name }))
        setClients(data)
      } catch (e) {
        console.error(e)
      }
    }
    fetchClients()
  }, [companyCode])

  const handleDoubleClick = (item: Item, field: typeof editField) => {
    setEditingId(item.item_id)
    setEditField(field)
    setEditValue(String(item[field!] || ""))
  }

  const handleKeyDown = (e: React.KeyboardEvent, item: Item) => {
    if (e.key === "Enter") {
      handleSaveEdit(item, editField, editValue)
    } else if (e.key === "Escape") {
      setEditingId(null)
      setEditField(null)
    }
  }

  const handleRowClick = (e: React.MouseEvent, itemId: string) => {
    if (e.shiftKey && lastSelectedId) {
      e.preventDefault()
      const ids = paginatedItems.map(i => i.item_id)
      const startIdx = ids.indexOf(lastSelectedId)
      const endIdx = ids.indexOf(itemId)
      if (startIdx !== -1 && endIdx !== -1) {
        const range = ids.slice(Math.min(startIdx, endIdx), Math.max(startIdx, endIdx) + 1)
        const newSelected = new Set(selectedItemIds)
        range.forEach(id => newSelected.add(id))
        setSelectedItemIds(newSelected)
      }
    }
  }

  const getDisplayStatus = (item: Item) => {
    const today = new Date(); today.setHours(0,0,0,0)
    const isExpired = item.expiration_date && new Date(item.expiration_date) < today
    const isExpiring = item.expiration_date && !isExpired && Math.ceil((new Date(item.expiration_date).getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) <= 30
    return isExpired ? "만료됨" : (isExpiring ? "임박" : (item.status || "정상"))
  }

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "정상":
        return <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-400">{t('정상')}</span>
      case "부족":
        return <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-yellow-50 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400 animate-pulse">{t('재고 부족')}</span>
      case "품절":
        return <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-400">{t('품절')}</span>
      case "임박":
        return <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-orange-50 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400 animate-pulse">{t('유통기한 임박')}</span>
      case "만료됨":
        return <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">{t('유통기한 만료')}</span>
      default:
        return <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-neutral-100 text-neutral-600">{status}</span>
    }
  }

  const getExpirationBadge = (expDate: string | undefined) => {
    if (!expDate) return "-"
    const today = new Date(); today.setHours(0,0,0,0)
    const exp = new Date(expDate)
    const diff = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
    
    if (diff < 0) return <span className="text-red-600 font-bold">{t('만료 (')}{expDate})</span>
    if (diff <= 7) return <span className="text-orange-600 font-bold">D-{diff} ({expDate})</span>
    if (diff <= 30) return <span className="text-yellow-600 font-medium">D-{diff} ({expDate})</span>
    return <span className="text-neutral-500 font-medium">{expDate}</span>
  }

  const SortIcon = ({ col }: { col: typeof sortColumn }) => {
    if (sortColumn !== col) return <span className="ml-1 text-neutral-300 dark:text-neutral-600"><ArrowUp className="w-3 h-3 inline-block" /></span>
    return sortDirection === "asc"
      ? <ArrowUp className="w-3.5 h-3.5 inline-block ml-1 text-blue-500" />
      : <ArrowDown className="w-3.5 h-3.5 inline-block ml-1 text-blue-500" />
  }

  if (loading) {
    return <div className="py-12 text-center text-neutral-500 dark:text-neutral-400 font-bold">{t('자재 데이터를 불러오는 중...')}</div>
  }

  return (
    <div className="space-y-4 font-medium">
      {indexError && (
        <div className="p-4 bg-red-50/50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 rounded-2xl flex items-center gap-3">
          <AlertTriangle className="w-5 h-5" />
          <div className="text-xs font-semibold">
            {t('Firebase 인덱스 구성 중입니다. 인덱스가 아직 빌드되지 않은 필터링 정렬 쿼리를 수행하고 있습니다. 잠시만 대기해 주세요.')}</div>
        </div>
      )}

      {/* Control Panel */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-white dark:bg-neutral-900 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
        <div className="relative w-full sm:max-w-xs">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            placeholder={t('자재명, 바코드(SKU) 검색...')}
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 text-neutral-850 dark:text-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {selectedItemIds.size > 0 && (
            <>
              <span className="text-xs font-bold text-blue-600 dark:text-blue-400 px-2.5 py-1.5 bg-blue-50 dark:bg-blue-900/30 rounded-xl shadow-inner">
                {selectedItemIds.size}{t('개 선택됨')}</span>
              <button
                onClick={() => printItems('선택 자재 목록', items.filter(i => selectedItemIds.has(i.item_id)))}
                className="px-3.5 py-2 border border-blue-200 text-blue-600 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />
                {t('바코드 인쇄')}
              </button>
              <button
                onClick={() => setIsMoveModalOpen(true)}
                className="px-3.5 py-2 border border-blue-200 text-blue-600 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
              >
                <FolderClosed className="w-4 h-4" />
                {t('이동')}</button>
            </>
          )}

          <button
            onClick={() => {
              const { maxItems } = getPlanLimits(appUser) as any
              if (items.length >= maxItems) {
                toast.error(`현재 요금제 자재 개수 한도(${maxItems}개)에 도달하였습니다. 요금제를 업그레이드해주세요.`)
                return
              }
              setIsAdding(prev => !prev)
            }}
            className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-extrabold transition-all shadow-md shadow-blue-500/20 flex items-center gap-1.5 ml-auto"
          >
            <Plus className="w-4.5 h-4.5" />
            {t('자재 직접 등록')}</button>
        </div>
      </div>

      {isAdding && (
        <AddItemForm
          newItem={newItem}
          setNewItem={setNewItem}
          isAddingItem={isAddingItem}
          folderType={folderType}
          clients={clients}
          onCancel={() => setIsAdding(false)}
          onSubmit={handleAddNewItem}
        />
      )}

      {/* Main Table */}
      {/* Mobile Liquid Glass Card View */}
      {isLiquidGlassActive ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 my-4">
          {paginatedItems.map((item) => (
            <LiquidGlassCard
              key={item.item_id}
              title={item.item_name}
              badge={
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                  item.quantity < (item.safety_stock || 5)
                    ? "bg-red-100 text-red-600 dark:bg-red-950/40 dark:text-red-400"
                    : "bg-emerald-100 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400"
                }`}>
                  {item.quantity < (item.safety_stock || 5) ? t('재고부족') : t('정상재고')}
                </span>
              }
            >
              <div className="space-y-2 text-sm">
                <div className="flex justify-between items-center text-neutral-600 dark:text-neutral-300">
                  <span>{t('보유 수량')}</span>
                  <span className="font-extrabold text-base text-blue-600 dark:text-blue-400 font-mono">
                    {item.quantity.toLocaleString()} {item.unit || "개"}
                  </span>
                </div>
                <div className="flex justify-between items-center text-neutral-500 text-xs">
                  <span>{t('단가')}</span>
                  <span className="font-bold font-mono">₩{(item.price || 0).toLocaleString()}</span>
                </div>
                {item.target_client && (
                  <div className="flex justify-between items-center text-neutral-500 text-xs pt-1 border-t border-neutral-100 dark:border-neutral-800">
                    <span>{t('거래처')}</span>
                    <span className="font-semibold">{item.target_client}</span>
                  </div>
                )}
              </div>

              {/* 모바일 액션 바 */}
              <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-800 flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <button onClick={(e) => { e.stopPropagation(); setTransactionItem(item); setTransactionType("OUT"); setTxQty(""); setTxMemo(""); }} className="px-3 py-1.5 bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400 hover:bg-red-100 transition-colors rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm"><Minus className="w-3.5 h-3.5"/> {t('출고')}</button>
                  <button onClick={(e) => { e.stopPropagation(); setTransactionItem(item); setTransactionType("IN"); setTxQty(""); setTxMemo(""); }} className="px-3 py-1.5 bg-green-50 text-green-600 dark:bg-green-900/30 dark:text-green-400 hover:bg-green-100 transition-colors rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm"><Plus className="w-3.5 h-3.5"/> {t('입고')}</button>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={(e) => { e.stopPropagation(); setOrderItem(item); setOrderQty(""); setOrderClient(item.target_client || ""); }} className="p-2 text-neutral-400 hover:text-blue-500 transition-colors"><FileCheck className="w-4.5 h-4.5" /></button>
                  <button onClick={(e) => { e.stopPropagation(); setItemToDelete(item); }} className="p-2 text-neutral-400 hover:text-red-500 transition-colors"><Trash2 className="w-4.5 h-4.5" /></button>
                </div>
              </div>
            </LiquidGlassCard>
          ))}
        </div>
      ) : (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
        <table className="w-full text-left text-sm whitespace-nowrap">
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
                <td colSpan={(folderType === "CONSUMABLE" || folderId === "all") ? 10 : 9} className="py-12 text-center text-neutral-500 dark:text-neutral-400">
                  <div className="flex flex-col items-center gap-2">
                    <Search className="w-8 h-8 text-neutral-300 dark:text-neutral-600" />
                    <p>{t('표시할 자재가 없습니다.')}</p>
                  </div>
                </td>
              </tr>
            ) : (
              paginatedItems.map(item => (
                <tr
                  key={item.item_id}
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
                        {item.price ? `₩${item.price.toLocaleString()}` : "-"}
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
                      className="py-3 px-4 cursor-pointer"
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
                          className="w-32 p-1 border-2 border-blue-500 rounded bg-white dark:bg-neutral-950 text-sm focus:outline-none"
                        />
                      ) : (
                        <div className="flex items-center gap-2 group-hover:text-blue-500">
                          <span className="text-xs text-blue-400 group-hover:text-blue-600"><Edit2 className="w-4 h-4" /></span>
                          {getExpirationBadge(item.expiration_date)}
                        </div>
                      )}
                    </td>
                  )}
                  <td className="py-3 px-4">{getStatusBadge(getDisplayStatus(item))}</td>
                  <td className="py-3 px-4">
                    <div className="flex items-center justify-center gap-2" onClick={e => e.stopPropagation()}>
                      <button
                        onClick={() => { setTransactionItem(item); setTransactionType("OUT"); setTxQty(""); setTxMemo(""); }}
                        className="p-1 rounded bg-red-50 text-red-600 hover:bg-red-100 transition-colors"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <div
                        className="min-w-[4rem] text-center cursor-pointer group/qty"
                        onDoubleClick={() => {
                          handleDoubleClick(item, "quantity")
                          setEditUnitValue(item.unit || "개")
                        }}
                      >
                        {editingId === item.item_id && editField === "quantity" ? (
                          <div className="flex flex-col items-center gap-1">
                            <div className="flex items-center gap-1 bg-white dark:bg-neutral-950 p-1 rounded border-2 border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/50">
                              <input
                                ref={inputRef}
                                type="number"
                                value={editValue}
                                onChange={e => setEditValue(e.target.value)}
                                onKeyDown={e => {
                                  if (e.key === "Enter") {
                                    handleSaveQuantityAndUnit(item, Number(editValue), editUnitValue)
                                  } else if (e.key === "Escape") {
                                    setEditingId(null)
                                    setEditField(null)
                                  }
                                }}
                                className="w-12 text-center bg-transparent focus:outline-none"
                              />
                              <input
                                list="unit-options"
                                value={editUnitValue}
                                onChange={e => setEditUnitValue(e.target.value)}
                                onKeyDown={e => {
                                  if (e.key === "Enter") {
                                    handleSaveQuantityAndUnit(item, Number(editValue), editUnitValue)
                                  } else if (e.key === "Escape") {
                                    setEditingId(null)
                                    setEditField(null)
                                  }
                                }}
                                placeholder={t('단위')}
                                className="w-14 text-xs bg-transparent focus:outline-none"
                              />
                              <datalist id="unit-options">
                                {['개', 'BOX', 'kg', 'g', 'L', 'ml', 'm', 'cm', 'set'].map(u => <option key={u} value={u} />)}
                              </datalist>
                            </div>
                            <button
                              onClick={() => handleSaveQuantityAndUnit(item, Number(editValue), editUnitValue)}
                              className="text-[10px] px-2 py-0.5 bg-blue-100 text-blue-700 hover:bg-blue-200 dark:bg-blue-900/50 dark:text-blue-300 rounded font-bold w-full"
                            >
                              {t('저장(Enter)')}</button>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center">
                            <span className="text-base font-bold text-neutral-900 dark:text-white leading-none">{item.quantity}</span>
                            <span className="text-[10px] text-neutral-400 leading-none">{item.unit}</span>
                          </div>
                        )}
                      </div>
                      <button
                        onClick={() => { setTransactionItem(item); setTransactionType("IN"); setTxQty(""); setTxMemo(""); }}
                        className="p-1 rounded bg-green-50 text-green-600 hover:bg-green-100 transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => { setOrderItem(item); setOrderQty(""); setOrderClient(item.target_client || ""); }}
                        className="p-1 rounded bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors ml-1"
                        title={t('발주 상신')}
                      >
                        <FileCheck className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                  <td
                    className="py-3 px-4 text-right cursor-pointer"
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
                      <div className="flex items-center justify-end gap-2 text-neutral-500">
                        <span className="text-xs text-neutral-400 opacity-0 group-hover:opacity-100"><Edit2 className="w-3 h-3" /></span>
                        {item.safety_stock}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4 text-center" onClick={e => e.stopPropagation()}>
                    <button
                      onClick={() => setItemToDelete(item)}
                      className="p-1.5 text-neutral-400 hover:text-red-500 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      )}

      {/* Pagination Controls */}
      {!isLiquidGlassActive && totalPages > 1 && (
        <div className="flex justify-between items-center px-4 py-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm mt-4">
          <button 
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="px-4 py-2 text-sm font-bold bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {t('이전')}
          </button>
          <span className="text-sm font-bold text-neutral-500">
            {currentPage} / {totalPages}
          </span>
          <button 
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="px-4 py-2 text-sm font-bold bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {t('다음')}
          </button>
        </div>
      )}
      {isLiquidGlassActive && totalPages > 1 && (
        <div className="flex justify-between items-center px-4 py-3 mt-4 bg-transparent border border-white/20 dark:border-neutral-800/50 backdrop-blur-md rounded-2xl shadow-lg">
          <button 
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="px-4 py-2 text-sm font-bold bg-white/50 hover:bg-white/70 dark:bg-neutral-800/50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-all"
          >
            {t('이전')}
          </button>
          <span className="text-sm font-extrabold text-neutral-700 dark:text-neutral-300">
            {currentPage} / {totalPages}
          </span>
          <button 
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="px-4 py-2 text-sm font-bold bg-white/50 hover:bg-white/70 dark:bg-neutral-800/50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-all"
          >
            {t('다음')}
          </button>
        </div>
      )}

      <MoveItemsModal
        isOpen={isMoveModalOpen}
        folders={folders || []}
        onClose={() => setIsMoveModalOpen(false)}
        onMove={handleMoveItems}
      />

      {/* Transaction Modal */}
      {transactionItem && transactionType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-xl overflow-hidden animate-in zoom-in-95 border border-neutral-200 dark:border-neutral-800">
            <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30 flex justify-between items-center">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white">
                {transactionType === "IN" ? "📥 입고 처리" : "📤 출고 처리"}
              </h3>
              <button onClick={() => setTransactionItem(null)} className="p-1 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg text-neutral-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">{t('자재명')}</label>
                <div className="text-sm font-bold text-neutral-800 dark:text-neutral-250">{transactionItem.item_name}</div>
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">{t('수량 *')}</label>
                <input
                  type="number"
                  placeholder={t('증감할 수량 입력')}
                  value={txQty}
                  onChange={e => setTxQty(e.target.value)}
                  className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">{t('메모')}</label>
                <input
                  type="text"
                  placeholder={t('예: 입고처 납품, 테스트 출고 등')}
                  value={txMemo}
                  onChange={e => setTxMemo(e.target.value)}
                  className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none"
                />
              </div>
            </div>
            <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3">
              <button onClick={() => setTransactionItem(null)} className="flex-1 py-2.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-bold">{t('취소')}</button>
              <button
                onClick={() => {
                  handleTransactionSubmit(transactionItem, transactionType, txQty, txMemo)
                  setTransactionItem(null)
                }}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-lg"
              >
                {t('처리 완료')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {itemToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 p-5 space-y-4">
            <h3 className="text-lg font-bold text-neutral-900 dark:text-white">{t('자재 삭제')}</h3>
            <p className="text-sm text-neutral-500 leading-relaxed">
              {t('정말로')}<strong>"{itemToDelete.item_name}"</strong> {t('자재를 삭제하시겠습니까?')}<br />
              {t('이 작업은 되돌릴 수 없습니다.')}</p>
            <div className="flex gap-3">
              <button onClick={() => setItemToDelete(null)} className="flex-1 py-2.5 bg-neutral-100 hover:bg-neutral-200 rounded-xl text-xs font-bold">{t('취소')}</button>
              <button onClick={() => handleDeleteItem(itemToDelete)} className="flex-1 py-2.5 bg-red-600 hover:bg-red-750 text-white rounded-xl text-xs font-bold shadow-lg">{t('삭제')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Order Modal */}
      {orderItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-xl overflow-hidden animate-in zoom-in-95 border border-neutral-200 dark:border-neutral-800">
            <div className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30 flex justify-between items-center">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <FileCheck className="w-5 h-5 text-blue-500"/> {t('발주 상신')}
              </h3>
              <button onClick={() => setOrderItem(null)} className="p-1 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg text-neutral-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">{t('발주 품목')}</label>
                <div className="text-sm font-bold text-neutral-800 dark:text-neutral-200">{orderItem.item_name}</div>
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">{t('발주 수량 *')}</label>
                <input
                  type="number"
                  placeholder={t('발주할 수량 입력')}
                  value={orderQty}
                  onChange={e => setOrderQty(e.target.value)}
                  className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1.5">{t('수신 거래처')}</label>
                <select
                  value={orderClient}
                  onChange={e => setOrderClient(e.target.value)}
                  className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none"
                >
                  <option value="">{t('거래처 선택 (없음)')}</option>
                  {clients.map(c => (
                    <option key={c.id} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3">
              <button onClick={() => setOrderItem(null)} className="flex-1 py-2.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-bold">{t('취소')}</button>
              <button
                onClick={() => {
                  handleOrderSubmit(orderItem, orderQty, orderClient, appUser?.user_name || "")
                  setOrderItem(null)
                }}
                disabled={isSubmittingOrder}
                className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-lg disabled:opacity-50"
              >
                {isSubmittingOrder ? t('처리 중...') : t('상신 완료')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
