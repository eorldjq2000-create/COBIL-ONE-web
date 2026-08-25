"use client"

import { useState, useEffect, use } from "react"
import { collection, query, onSnapshot, orderBy, doc, getDoc } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { toast } from "sonner"
import { getPlanLimits } from "@/lib/planLimits"
import { useApiClient } from "@/lib/apiClient"
import { Folder } from "./warehouse-detail/types"
import { useWarehouseFolderDnD } from "./warehouse-detail/useWarehouseFolderDnD"
import { useWarehouseFolderOperations } from "./warehouse-detail/useWarehouseFolderOperations"

export type { Folder }

export function useWarehouseDetail(paramsPromise: Promise<{ id: string }>) {
  const unwrappedParams = use(paramsPromise)
  const list_id = unwrappedParams.id
  const { appUser } = useAuth()
  const company_code = appUser?.company_code
  const { canUseScanner, canUseExcel } = getPlanLimits(appUser)
  const apiFetch = useApiClient()
  
  const [listName, setListName] = useState("Loading...")
  const [folders, setFolders] = useState<Folder[]>([])
  const [selectedFolderId, setSelectedFolderId] = useState<string>("all")
  const [isScannerOpen, setIsScannerOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState("")
  const [newFolderType, setNewFolderType] = useState<"GENERAL" | "CONSUMABLE">("GENERAL")
  const [isAddingFolder, setIsAddingFolder] = useState(false)
  const [draggedOverFolderId, setDraggedOverFolderId] = useState<string | null>(null)

  const [editingFolderId, setEditingFolderId] = useState<string | null>(null)
  const [editingFolderName, setEditingFolderName] = useState("")

  const [deletingFolder, setDeletingFolder] = useState<Folder | null>(null)
  const [deleteOption, setDeleteOption] = useState<"KEEP_ITEMS" | "DELETE_ITEMS">("KEEP_ITEMS")

  // Fetch List Name & Folders
  useEffect(() => {
    if (!db) {
      toast.error("Firebase 환경변수가 설정되지 않았습니다.")
      setListName("환경변수 오류")
      return
    }

    if (!company_code) return

    // Get List Name
    const fetchList = async () => {
      try {
        const listRef = doc(db, "Companies", company_code, "Inventory_Lists", list_id)
        const listSnap = await getDoc(listRef)
        if (listSnap.exists()) {
          const data = listSnap.data()
          const b = data.branch_id || "공통"
          setListName(`[${b}] ${data.list_name}`)
        } else {
          setListName("알 수 없는 목록")
        }
      } catch (err) {
        console.warn("오프라인 창고 정보 로드 실패:", err)
        setListName("임시 오프라인 창고")
      }
    }
    fetchList()

    // Listen to Folders — onSnapshot 읽기는 그대로 유지
    const foldersRef = collection(db, "Companies", company_code, "Lists", list_id, "Folders")
    const unsubscribeFolders = onSnapshot(query(foldersRef, orderBy("folder_name")), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ folder_id: doc.id, ...doc.data() })) as Folder[]
      data.sort((a, b) => (a.folder_name || '').localeCompare(b.folder_name || '', 'ko', { numeric: true }))
      setFolders(data)
    }, (error) => {
      console.error(error)
      toast.error("폴더를 불러오는 중 오류가 발생했습니다.")
    })

    return () => unsubscribeFolders()
  }, [list_id, company_code])

  const { handleDrop } = useWarehouseFolderDnD({
    company_code: company_code ?? undefined,
    list_id,
    folders,
    selectedFolderId,
    setDraggedOverFolderId,
    apiFetch
  })

  const {
    handleAddFolder: executeAddFolder,
    handleSaveFolderName: executeSaveFolderName,
    handleDeleteFolder: executeDeleteFolder
  } = useWarehouseFolderOperations({
    company_code: company_code ?? undefined,
    list_id,
    apiFetch
  })

  const handleAddFolder = () => executeAddFolder({
    newFolderName,
    newFolderType,
    setNewFolderName,
    setNewFolderType,
    setIsAddingFolder
  })

  const handleSaveFolderName = (folderId: string) => executeSaveFolderName({
    folderId,
    editingFolderName,
    setEditingFolderId
  })

  const handleDeleteFolder = () => executeDeleteFolder({
    deletingFolder,
    deleteOption,
    selectedFolderId,
    setSelectedFolderId,
    setDeletingFolder
  })

  const generalFolders = folders.filter(f => !f.folder_type || f.folder_type === "GENERAL")
  const consumableFolders = folders.filter(f => f.folder_type === "CONSUMABLE")

  return {
    list_id,
    appUser,
    canUseScanner,
    canUseExcel,
    listName,
    folders,
    selectedFolderId,
    setSelectedFolderId,
    isScannerOpen,
    setIsScannerOpen,
    newFolderName,
    setNewFolderName,
    newFolderType,
    setNewFolderType,
    isAddingFolder,
    setIsAddingFolder,
    draggedOverFolderId,
    setDraggedOverFolderId,
    editingFolderId,
    setEditingFolderId,
    editingFolderName,
    setEditingFolderName,
    deletingFolder,
    setDeletingFolder,
    deleteOption,
    setDeleteOption,
    generalFolders,
    consumableFolders,
    handleAddFolder,
    handleDrop,
    handleSaveFolderName,
    handleDeleteFolder
  }
}
