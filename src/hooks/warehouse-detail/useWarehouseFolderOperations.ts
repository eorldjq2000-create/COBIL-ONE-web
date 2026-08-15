import { toast } from "sonner"
import { Folder } from "./types"

interface UseWarehouseFolderOperationsParams {
  company_code?: string
  list_id: string
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>
}

export function useWarehouseFolderOperations({
  company_code,
  list_id,
  apiFetch
}: UseWarehouseFolderOperationsParams) {
  const handleAddFolder = async ({
    newFolderName,
    newFolderType,
    setNewFolderName,
    setNewFolderType,
    setIsAddingFolder
  }: {
    newFolderName: string
    newFolderType: "GENERAL" | "CONSUMABLE"
    setNewFolderName: (name: string) => void
    setNewFolderType: (type: "GENERAL" | "CONSUMABLE") => void
    setIsAddingFolder: (val: boolean) => void
  }) => {
    if (!newFolderName.trim() || !company_code) return
    try {
      const res = await apiFetch('/api/inventory/folders', {
        method: 'POST',
        body: JSON.stringify({
          listId: list_id,
          folder_name: newFolderName.trim(),
          folder_type: newFolderType
        })
      })
      if (!res.ok) {
        const errData = await res.json()
        throw new Error(errData.error || '폴더 추가 실패')
      }
      setNewFolderName("")
      setNewFolderType("GENERAL")
      setIsAddingFolder(false)
      toast.success("폴더가 추가되었습니다.")
    } catch (e: any) {
      console.error(e)
      toast.error(e.message || "폴더 추가 실패")
    }
  }

  const handleSaveFolderName = async ({
    folderId,
    editingFolderName,
    setEditingFolderId
  }: {
    folderId: string
    editingFolderName: string
    setEditingFolderId: (id: string | null) => void
  }) => {
    if (!editingFolderName.trim() || !company_code) return
    try {
      const res = await apiFetch('/api/inventory/folders', {
        method: 'PUT',
        body: JSON.stringify({
          listId: list_id,
          folderId,
          folder_name: editingFolderName.trim()
        })
      })
      if (!res.ok) {
        const errData = await res.json()
        throw new Error(errData.error || '이름 변경 실패')
      }
      setEditingFolderId(null)
      toast.success("폴더 이름이 변경되었습니다.")
    } catch (e: any) {
      console.error(e)
      toast.error(e.message || "이름 변경 실패")
    }
  }

  const handleDeleteFolder = async ({
    deletingFolder,
    deleteOption,
    selectedFolderId,
    setSelectedFolderId,
    setDeletingFolder
  }: {
    deletingFolder: Folder | null
    deleteOption: "KEEP_ITEMS" | "DELETE_ITEMS"
    selectedFolderId: string
    setSelectedFolderId: (id: string) => void
    setDeletingFolder: (folder: Folder | null) => void
  }) => {
    if (!deletingFolder || !company_code) return
    try {
      const res = await apiFetch('/api/inventory/folders', {
        method: 'DELETE',
        body: JSON.stringify({
          listId: list_id,
          folderId: deletingFolder.folder_id,
          deleteOption
        })
      })
      if (!res.ok) {
        const errData = await res.json()
        throw new Error(errData.error || '폴더 삭제 실패')
      }
      if (selectedFolderId === deletingFolder.folder_id) {
        setSelectedFolderId("all")
      }
      setDeletingFolder(null)
      toast.success("폴더가 삭제되었습니다.")
    } catch (e: any) {
      console.error(e)
      toast.error(e.message || "폴더 삭제 실패")
    }
  }

  return {
    handleAddFolder,
    handleSaveFolderName,
    handleDeleteFolder
  }
}
