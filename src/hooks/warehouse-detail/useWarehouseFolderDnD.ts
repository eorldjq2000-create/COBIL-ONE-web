import React from "react"
import { toast } from "sonner"
import { Folder } from "./types"

interface UseWarehouseFolderDnDParams {
  company_code?: string
  list_id: string
  folders: Folder[]
  selectedFolderId: string
  setDraggedOverFolderId: (id: string | null) => void
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>
}

export function useWarehouseFolderDnD({
  company_code,
  list_id,
  folders,
  selectedFolderId,
  setDraggedOverFolderId,
  apiFetch
}: UseWarehouseFolderDnDParams) {
  const handleDrop = async (e: React.DragEvent, targetFolderId: string) => {
    e.preventDefault()
    setDraggedOverFolderId(null)
    if (!company_code) return

    let dragData: { ids?: string[]; type?: string } | undefined
    try {
      const dataStr = e.dataTransfer.getData("application/json")
      if (dataStr) {
        dragData = JSON.parse(dataStr)
      } else {
        const textData = e.dataTransfer.getData("text/plain")
        if (!textData) return
        dragData = { ids: textData.split(","), type: "GENERAL" }
      }
    } catch {
      return
    }

    if (!dragData || !dragData.ids || dragData.ids.length === 0) return

    if (selectedFolderId === targetFolderId) return

    let targetType = "GENERAL"
    if (targetFolderId !== "all") {
      const targetFolder = folders.find(f => f.folder_id === targetFolderId)
      if (targetFolder) {
        targetType = targetFolder.folder_type || "GENERAL"
      }
    }

    if (dragData.type === "MIXED") {
      toast.error("일반 자재와 소모품을 섞어서 이동할 수 없습니다.")
      return
    }

    if (targetFolderId !== "all" && dragData.type !== targetType) {
      toast.error(
        dragData.type === "CONSUMABLE"
          ? "유통기한이 설정된 자재는 소모품 유형 폴더로만 이동할 수 있습니다."
          : "일반 자재는 소모품 폴더로 이동할 수 없습니다."
      )
      return
    }

    const actualFolderId = targetFolderId === "all" ? "unassigned" : targetFolderId

    try {
      // 기존 /api/inventory/items PUT의 isMultiMove 분기 재사용 (단일도 배열로 전송)
      const res = await apiFetch('/api/inventory/items', {
        method: 'PUT',
        body: JSON.stringify({
          company_code,
          listId: list_id,
          isMultiMove: true,
          itemIds: dragData.ids,
          folderId: actualFolderId
        })
      })
      if (!res.ok) {
        const errData = await res.json()
        throw new Error(errData.error || '자재 이동 실패')
      }
      toast.success(
        dragData.ids.length > 1
          ? `${dragData.ids.length}개의 자재를 성공적으로 이동했습니다.`
          : "자재를 성공적으로 이동했습니다."
      )
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || "자재 이동에 실패했습니다.")
    }
  }

  return { handleDrop }
}
