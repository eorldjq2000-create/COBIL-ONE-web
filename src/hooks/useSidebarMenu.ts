"use client"

import { useSidebarAuth } from "./sidebar/useSidebarAuth"
import { useSidebarUI } from "./sidebar/useSidebarUI"
import { useSidebarWarehouse } from "./sidebar/useSidebarWarehouse"
import { resolveWarehouseBranchUid } from "./sidebar/useWarehouseMutations"
import { getPlanLimits } from "@/lib/planLimits"
import { addDoc, collection, serverTimestamp } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { isLocalInstallMode } from "@/lib/local/localMode"
import { toast } from "sonner"

export interface InventoryList {
  list_id: string
  list_name: string
  is_deleted: boolean
}

export function useSidebarMenu(onClose: () => void) {
  const auth = useSidebarAuth()
  const warehouse = useSidebarWarehouse(auth.appUser, auth.currentViewBranchId)
  const ui = useSidebarUI(warehouse.lists)

  // Map UI State Handlers to Mutations for exact Signature Match with Sidebar.tsx
  const handleUpdateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!ui.editingList || !ui.editingListForm.name.trim()) return
    if (!auth.appUser?.company_code) return
    
    warehouse.updateListMutation.mutate({
      company_code: auth.appUser.company_code,
      listId: ui.editingList.list_id,
      list_name: ui.editingListForm.name.trim(),
      branch_id: ui.editingListForm.branch_id
    }, {
      onSuccess: () => ui.setEditingList(null)
    })
  }

  const handleDeleteList = async (listId: string, listName: string) => {
    if (!confirm(`'${listName}' 창고를 정말 삭제하시겠습니까?\n삭제된 창고는 복구할 수 없습니다.`)) return
    if (!auth.appUser?.company_code) return
    
    warehouse.deleteListMutation.mutate({
      company_code: auth.appUser.company_code,
      listId
    })
  }

  const handleCreateList = async () => {
    if (!ui.newListName.trim()) return
    if (!auth.appUser?.company_code) return

    const { maxLists } = getPlanLimits(auth.appUser)
    if (warehouse.lists.length >= maxLists) {
      ui.setUpgradeFeature(`창고 ${maxLists}개 한도 도달`)
      return
    }

    const branchUid = resolveWarehouseBranchUid(auth.appUser, ui.newBranchId)

    warehouse.createListMutation.mutate({
      company_code: auth.appUser.company_code,
      list_name: ui.newListName.trim(),
      branch_id: ui.newBranchId || null,
      branch_uid: branchUid,
      appUser: auth.appUser
    }, {
      onSuccess: () => {
        ui.setNewListName("")
        ui.setNewBranchId("")
        ui.setIsCreateModalOpen(false)
        ui.setIsListsExpanded(true)
      }
    })
  }

  const handleSaveListName = async (listId: string) => {
    if (!ui.editingListName.trim()) return
    if (!auth.appUser?.company_code) return
    
    warehouse.updateListMutation.mutate({
      company_code: auth.appUser.company_code,
      listId,
      list_name: ui.editingListName.trim()
    }, {
      onSuccess: () => ui.setEditingListId(null)
    })
  }

  // Folder mutation (kept simple as it was less critical)
  const handleCreateFolder = async () => {
    if (isLocalInstallMode() || !db || !ui.newFolderName.trim() || !auth.appUser?.company_code) return
    try {
      const folderBranchUid = resolveWarehouseBranchUid(auth.appUser)
      await addDoc(collection(db, "Companies", auth.appUser.company_code, "Inventory_Folders"), {
        folder_name: ui.newFolderName.trim(),
        order: warehouse.folders.length,
        company_code: auth.appUser.company_code,
        branch_id: (auth.appUser as any).branch_id ?? auth.appUser.branch ?? null,
        branch_uid: folderBranchUid,
        created_at: serverTimestamp()
      })
      toast.success("새 폴더가 추가되었습니다.")
      ui.setNewFolderName("")
      ui.setIsCreateFolderModalOpen(false)
      ui.setIsListsExpanded(true)
    } catch (error) {
      console.error(error)
      toast.error("폴더 생성 실패")
    }
  }

  return {
    ...auth,
    ...ui,
    ...warehouse,
    handleUpdateWarehouse,
    handleDeleteList,
    handleCreateList,
    handleSaveListName,
    handleCreateFolder
  }
}
