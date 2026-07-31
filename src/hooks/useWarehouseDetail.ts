"use client"

import { useState, useEffect, use } from "react"
import { 
  collection, query, onSnapshot, orderBy, addDoc, 
  doc, getDoc, updateDoc, deleteDoc, where, getDocs, writeBatch 
} from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { toast } from "sonner"
import { getPlanLimits } from "@/lib/planLimits"

export interface Folder {
  folder_id: string
  list_id: string
  folder_name: string
  folder_type?: "GENERAL" | "CONSUMABLE"
}

export function useWarehouseDetail(paramsPromise: Promise<{ id: string }>) {
  const unwrappedParams = use(paramsPromise)
  const list_id = unwrappedParams.id
  const { appUser } = useAuth()
  const companyCode = appUser?.company_code
  const { canUseScanner, canUseExcel } = getPlanLimits(appUser)
  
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

    if (!companyCode) return

    // Get List Name
    const fetchList = async () => {
      try {
        const listRef = doc(db, "Companies", companyCode, "Inventory_Lists", list_id)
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

    // Listen to Folders
    const foldersRef = collection(db, "Companies", companyCode, "Lists", list_id, "Folders")
    const unsubscribeFolders = onSnapshot(query(foldersRef, orderBy("folder_name")), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ folder_id: doc.id, ...doc.data() })) as Folder[]
      setFolders(data)
    }, (error) => {
      console.error(error)
      toast.error("폴더를 불러오는 중 오류가 발생했습니다.")
    })

    return () => unsubscribeFolders()
  }, [list_id, companyCode])

  const handleAddFolder = async () => {
    if (!newFolderName.trim() || !companyCode) return
    try {
      await addDoc(collection(db, "Companies", companyCode, "Lists", list_id, "Folders"), {
        list_id: list_id,
        folder_name: newFolderName.trim(),
        folder_type: newFolderType
      })
      setNewFolderName("")
      setNewFolderType("GENERAL")
      setIsAddingFolder(false)
      toast.success("폴더가 추가되었습니다.")
    } catch (e) {
      toast.error("폴더 추가 실패")
    }
  }

  const handleDrop = async (e: React.DragEvent, targetFolderId: string) => {
    e.preventDefault()
    setDraggedOverFolderId(null)
    if (!companyCode) return
    
    let dragData
    try {
      const dataStr = e.dataTransfer.getData("application/json")
      if (dataStr) {
        dragData = JSON.parse(dataStr)
      } else {
        const textData = e.dataTransfer.getData("text/plain")
        if (!textData) return
        dragData = { ids: textData.split(","), type: "GENERAL" }
      }
    } catch (err) {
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
      const itemIds = dragData.ids
      if (itemIds.length === 1) {
        const itemRef = doc(db, "Companies", companyCode, "Lists", list_id, "Items", itemIds[0])
        await updateDoc(itemRef, { folder_id: actualFolderId })
      } else {
        const batch = writeBatch(db)
        itemIds.forEach((id: string) => {
          const itemRef = doc(db, "Companies", companyCode, "Lists", list_id, "Items", id)
          batch.update(itemRef, { folder_id: actualFolderId })
        })
        await batch.commit()
      }
      toast.success(itemIds.length > 1 ? `${itemIds.length}개의 자재를 성공적으로 이동했습니다.` : "자재를 성공적으로 이동했습니다.")
    } catch (err) {
      console.error(err)
      toast.error("자재 이동에 실패했습니다.")
    }
  }

  const handleSaveFolderName = async (folderId: string) => {
    if (!editingFolderName.trim() || !companyCode) return
    try {
      await updateDoc(doc(db, "Companies", companyCode, "Lists", list_id, "Folders", folderId), {
        folder_name: editingFolderName.trim()
      })
      setEditingFolderId(null)
      toast.success("폴더 이름이 변경되었습니다.")
    } catch (e) {
      toast.error("이름 변경 실패")
    }
  }

  const handleDeleteFolder = async () => {
    if (!deletingFolder || !companyCode) return
    try {
      const itemsRef = collection(db, "Companies", companyCode, "Lists", list_id, "Items")
      const q = query(itemsRef, where("folder_id", "==", deletingFolder.folder_id))
      const snapshot = await getDocs(q)
      
      const batch = writeBatch(db)
      
      if (deleteOption === "DELETE_ITEMS") {
        snapshot.docs.forEach(docSnap => {
          batch.delete(docSnap.ref)
        })
      } else {
        snapshot.docs.forEach(docSnap => {
          batch.update(docSnap.ref, { folder_id: "unassigned" })
        })
      }
      
      await batch.commit()
      await deleteDoc(doc(db, "Companies", companyCode, "Lists", list_id, "Folders", deletingFolder.folder_id))
      
      if (selectedFolderId === deletingFolder.folder_id) {
        setSelectedFolderId("all")
      }
      setDeletingFolder(null)
      toast.success("폴더가 삭제되었습니다.")
    } catch (e) {
      console.error(e)
      toast.error("폴더 삭제 실패")
    }
  }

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
