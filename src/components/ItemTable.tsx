"use client"

import { useItemTable } from "@/hooks/useItemTable"
import AddItemForm from "./inventory/AddItemForm"
import { AlertTriangle } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/contexts/AuthContext"
import { printItems } from "@/lib/printUtils"
import { printLabels } from "@/lib/print/printLabels"
import { getPlanLimits } from "@/lib/planLimits"
import { useLanguage } from "@/contexts/LanguageContext"
import { useDesignMode } from "@/contexts/DesignModeContext"
import { ItemTableControls } from "./inventory/item-table/ItemTableControls"
import { ItemMobileCards } from "./inventory/item-table/ItemMobileCards"
import { ItemTablePagination } from "./inventory/item-table/ItemTablePagination"
import { ItemDesktopTable } from "./inventory/item-table/ItemDesktopTable"
import { ItemTableModals } from "./inventory/item-table/ItemTableModals"
import { useItemTableModalState } from "./inventory/item-table/useItemTableModalState"
import { useItemTableInteractions } from "./inventory/item-table/useItemTableInteractions"

interface ItemTableProps {
  listId: string
  folderId: string
  folderType?: "GENERAL" | "CONSUMABLE"
  folders?: { folder_id: string; folder_name: string; folder_type?: "GENERAL" | "CONSUMABLE" }[]
}

export default function ItemTable({ listId, folderId, folderType = "GENERAL", folders }: ItemTableProps) {
  const { t } = useLanguage()
  const { appUser } = useAuth()
  const { isLiquidGlassActive } = useDesignMode()

  const table = useItemTable(listId, folderId)
  const modalState = useItemTableModalState()
  const interactions = useItemTableInteractions({
    paginatedItems: table.paginatedItems,
    selectedItemIds: table.selectedItemIds,
    setSelectedItemIds: table.setSelectedItemIds,
    lastSelectedId: table.lastSelectedId,
    setEditingId: table.setEditingId,
    editField: table.editField,
    setEditField: table.setEditField,
    editValue: table.editValue,
    setEditValue: table.setEditValue,
    handleSaveEdit: table.handleSaveEdit,
  })

  if (table.loading) {
    return <div className="py-12 text-center text-neutral-500 dark:text-neutral-400 font-bold">{t('자재 데이터를 불러오는 중...')}</div>
  }

  return (
    <div className="space-y-4 font-medium">
      {table.indexError && (
        <div className="p-4 bg-red-50/50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50 text-red-600 dark:text-red-400 rounded-2xl flex items-center gap-3">
          <AlertTriangle className="w-5 h-5" />
          <div className="text-xs font-semibold">
            {t('Firebase 인덱스 구성 중입니다. 인덱스가 아직 빌드되지 않은 필터링 정렬 쿼리를 수행하고 있습니다. 잠시만 대기해 주세요.')}
          </div>
        </div>
      )}

      <ItemTableControls
        canAddItem
        onAddItem={() => {
          const { maxItems } = getPlanLimits(appUser) as any
          if (table.items.length >= maxItems) {
            toast.error(`현재 요금제 자재 개수 한도(${maxItems}개)에 도달하였습니다. 요금제를 업그레이드해주세요.`)
            return
          }
          table.setIsAdding(prev => !prev)
        }}
        onMoveSelected={() => table.setIsMoveModalOpen(true)}
        onPrintSelected={() => printItems('선택 자재 목록', table.items.filter(item => table.selectedItemIds.has(item.item_id)))}
        onPrintLabels={() => printLabels(table.items.filter(item => table.selectedItemIds.has(item.item_id)))}
        onSearchChange={table.setSearchQuery}
        searchQuery={table.searchQuery}
        selectedCount={table.selectedItemIds.size}
        t={t}
      />

      {table.isAdding && (
        <AddItemForm
          newItem={table.newItem}
          setNewItem={table.setNewItem}
          isAddingItem={table.isAddingItem}
          folderType={folderType}
          folderId={folderId}
          clients={table.clients}
          onCancel={() => table.setIsAdding(false)}
          onSubmit={table.handleAddNewItem}
        />
      )}

      {isLiquidGlassActive ? (
        <ItemMobileCards
          items={table.paginatedItems}
          onOpenTx={modalState.openTx}
          onOpenOrder={modalState.openOrder}
          onOpenDelete={table.setItemToDelete}
          onOpenHistory={modalState.setHistoryItem}
        />
      ) : (
        <ItemDesktopTable
          paginatedItems={table.paginatedItems}
          selectedItemIds={table.selectedItemIds}
          setSelectedItemIds={table.setSelectedItemIds}
          setLastSelectedId={table.setLastSelectedId}
          handleRowClick={interactions.handleRowClick}
          sortColumn={table.sortColumn}
          sortDirection={table.sortDirection}
          handleSort={table.handleSort}
          folderType={folderType}
          folderId={folderId}
          clients={table.clients}
          editingId={table.editingId}
          editField={table.editField}
          editValue={table.editValue}
          setEditValue={table.setEditValue}
          inputRef={table.inputRef}
          handleDoubleClick={interactions.handleDoubleClick}
          handleSaveEdit={table.handleSaveEdit}
          handleKeyDown={interactions.handleKeyDown}
          setTransactionItem={modalState.setTransactionItem}
          setTransactionType={modalState.setTransactionType}
          setTxQty={modalState.setTxQty}
          setTxMemo={modalState.setTxMemo}
          setOrderItem={modalState.setOrderItem}
          setOrderQty={modalState.setOrderQty}
          setOrderClient={modalState.setOrderClient}
          setItemToDelete={table.setItemToDelete}
          setHistoryItem={modalState.setHistoryItem}
        />
      )}

      <ItemTablePagination
        currentPage={table.currentPage}
        totalPages={table.totalPages}
        totalCount={table.totalCount}
        itemsPerPage={table.itemsPerPage}
        onPageChange={table.setCurrentPage}
      />

      <ItemTableModals
        folders={folders}
        isMoveModalOpen={table.isMoveModalOpen}
        setIsMoveModalOpen={table.setIsMoveModalOpen}
        handleMoveItems={table.handleMoveItems}
        modalState={modalState}
        itemToDelete={table.itemToDelete}
        setItemToDelete={table.setItemToDelete}
        handleDeleteItem={table.handleDeleteItem}
        clients={table.clients}
        isSubmittingOrder={table.isSubmittingOrder}
        handleTransactionSubmit={table.handleTransactionSubmit}
        handleOrderSubmit={table.handleOrderSubmit}
        appUserName={appUser?.user_name}
        t={t}
        listId={listId}
      />
    </div>
  )
}
