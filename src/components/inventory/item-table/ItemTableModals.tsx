import MoveItemsModal from "../MoveItemsModal"
import { ItemTransactionModal } from "./ItemTransactionModal"
import { ItemDeleteModal } from "./ItemDeleteModal"
import { ItemOrderModal } from "./ItemOrderModal"
import { ItemHistoryModal } from "./ItemHistoryModal"
import type { Item } from "@/hooks/useItemTable"
import type { useItemTableModalState } from "./useItemTableModalState"

interface ItemTableModalsProps {
  folders?: { folder_id: string; folder_name: string; folder_type?: "GENERAL" | "CONSUMABLE" }[]
  isMoveModalOpen: boolean
  setIsMoveModalOpen: (open: boolean) => void
  handleMoveItems: (folderId: string) => void
  modalState: ReturnType<typeof useItemTableModalState>
  itemToDelete: Item | null
  setItemToDelete: (item: Item | null) => void
  handleDeleteItem: (item: Item) => void
  clients: { id: string; name: string }[]
  isSubmittingOrder: boolean
  handleTransactionSubmit: (
    item: Item,
    type: "IN" | "OUT",
    qty: string,
    memo: string,
    reasonCode?: string
  ) => void
  handleOrderSubmit: (item: Item, qty: string, client: string, userName: string) => void
  appUserName?: string
  t: (key: string) => string
  listId?: string
}

export function ItemTableModals({
  folders,
  isMoveModalOpen,
  setIsMoveModalOpen,
  handleMoveItems,
  modalState,
  itemToDelete,
  setItemToDelete,
  handleDeleteItem,
  clients,
  isSubmittingOrder,
  handleTransactionSubmit,
  handleOrderSubmit,
  appUserName,
  t,
  listId,
}: ItemTableModalsProps) {
  return (
    <>
      <MoveItemsModal
        isOpen={isMoveModalOpen}
        folders={folders || []}
        onClose={() => setIsMoveModalOpen(false)}
        onMove={handleMoveItems}
      />

      <ItemTransactionModal
        item={modalState.transactionItem}
        transactionType={modalState.transactionType}
        quantity={modalState.txQty}
        memo={modalState.txMemo}
        reasonCode={modalState.reasonCode}
        t={t}
        onQuantityChange={modalState.setTxQty}
        onMemoChange={modalState.setTxMemo}
        onReasonChange={modalState.setReasonCode}
        onClose={() => {
          modalState.setTransactionItem(null)
          modalState.setReasonCode("")
        }}
        onSubmit={handleTransactionSubmit}
      />

      <ItemDeleteModal
        item={itemToDelete}
        onClose={() => setItemToDelete(null)}
        onDelete={(item) => {
          handleDeleteItem(item)
          setItemToDelete(null)
        }}
      />

      <ItemOrderModal
        item={modalState.orderItem}
        orderQty={modalState.orderQty}
        orderClient={modalState.orderClient}
        clients={clients}
        isSubmittingOrder={isSubmittingOrder}
        onQuantityChange={modalState.setOrderQty}
        onClientChange={modalState.setOrderClient}
        onClose={() => modalState.setOrderItem(null)}
        onSubmit={(item, qty, client) => {
          handleOrderSubmit(item, qty, client, appUserName || "")
          modalState.setOrderItem(null)
        }}
      />

      <ItemHistoryModal
        item={modalState.historyItem}
        listId={listId || ""}
        onClose={() => modalState.setHistoryItem(null)}
        t={t}
      />
    </>
  )
}
