"use client"

import { useState, useEffect, useMemo } from "react"
import { collection, query, onSnapshot, where, addDoc, serverTimestamp, updateDoc, doc } from "firebase/firestore"
import { db, auth } from "@/lib/firebase"
import { signOut } from "firebase/auth"
import { useAuth } from "@/contexts/AuthContext"
import { getPlanLimits } from "@/lib/planLimits"
import { usePathname, useRouter } from "next/navigation"
import { toast } from "sonner"
import { useOfflineSyncQueue } from "./useOfflineSyncQueue"


export interface InventoryList {
  list_id: string
  list_name: string
  is_deleted: boolean
}

export function useSidebarMenu(onClose: () => void) {
  const { appUser, currentViewBranchId, setCurrentViewBranchId } = useAuth()
  const pathname = usePathname()
  const router = useRouter()
  const [lists, setLists] = useState<any[]>([])
  const [folders, setFolders] = useState<any[]>([])
  const [branches, setBranches] = useState<{id: string, name: string}[]>([])
  const [apiSettings, setApiSettings] = useState<any>(null)
  
  const { pendingQueue } = useOfflineSyncQueue()

  useEffect(() => {
    if (!appUser?.company_code) return
    const unsub = onSnapshot(doc(db, "Companies", appUser.company_code, "Settings", "APIs"), snap => {
      if (snap.exists()) {
        setApiSettings(snap.data())
      } else {
        setApiSettings(null)
      }
    })
    return () => unsub()
  }, [appUser?.company_code])

  const hasModule = (id: string) => {
    if (appUser?.role === 'admin') return true;
    if (appUser?.subscriptionStatus === 'TRIAL' || !appUser?.subscriptionStatus) return true;
    const modStatus = appUser?.activeModules?.[id]?.status;
    return modStatus === 'ACTIVE' || modStatus === 'TRIAL';
  }

  const hasListPermission = appUser?.role === 'master' || appUser?.role === 'admin' || 
    appUser?.rank === '대표' || appUser?.rank === '이사' || appUser?.rank === '지점장' || appUser?.rank === '부장' || 
    appUser?.custom_permissions?.canManageWarehouse === true

  useEffect(() => {
    if (typeof window !== "undefined") {
      router.prefetch("/dashboard")
      router.prefetch("/warehouse/transactions")
      router.prefetch("/warehouse/clients")
      router.prefetch("/meetings")
      router.prefetch("/settings")
      router.prefetch("/board/notice")
      router.prefetch("/support")
      router.prefetch("/system-notices")
    }
  }, [router])

  useEffect(() => {
    if (lists.length > 0 && typeof window !== "undefined") {
      lists.forEach(list => {
        router.prefetch(`/warehouse/lists/${list.list_id}`)
      })
    }
  }, [lists, router])

  const [globalMenus, setGlobalMenus] = useState<Record<string, boolean>>({})

  useEffect(() => {
    const unsub = onSnapshot(doc(db, "system_config", "menus"), (docSnap) => {
      if (docSnap.exists()) {
        setGlobalMenus(docSnap.data() as Record<string, boolean>)
      }
    })
    return () => unsub()
  }, [])

  const [isWarehouseExpanded, setIsWarehouseExpanded] = useState(false)
  const [editingListId, setEditingListId] = useState<string | null>(null)
  const [editingListName, setEditingListName] = useState('')
  const [isListsExpanded, setIsListsExpanded] = useState(false)
  const [isOrdersExpanded, setIsOrdersExpanded] = useState(false)
  const [expandedErpModule, setExpandedErpModule] = useState<string | null>(null)

  // Hydration Mismatch 방지 및 현재 경로 기반 자동 펼침
  useEffect(() => {
    if (typeof window !== "undefined") {
      const currentModule = pathname.split('/')[1];
      const validModules = ["warehouse", "scm", "production", "sales", "finance", "hr", "approval", "collaboration"];
      
      if (validModules.includes(currentModule)) {
        setExpandedErpModule(currentModule);
      } else {
        const saved = localStorage.getItem("cobil_expanded_erp_module");
        if (saved) setExpandedErpModule(saved);
      }
    }
  }, [pathname])

  const toggleErpModule = (key: string) => {
    setExpandedErpModule(prev => {
      const next = prev === key ? null : key
      if (typeof window !== "undefined") {
        if (next) localStorage.setItem("cobil_expanded_erp_module", next)
        else localStorage.removeItem("cobil_expanded_erp_module")
      }
      return next
    })
  }

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [newListName, setNewListName] = useState("")
  const [newBranchId, setNewBranchId] = useState("")

  const [editingList, setEditingList] = useState<InventoryList | null>(null)
  const [editingListForm, setEditingListForm] = useState({ name: "", branch_id: "" })

  const [upgradeFeature, setUpgradeFeature] = useState<string | null>(null)

  const handleUpdateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingList || !editingListForm.name.trim()) return
    const companyCode = appUser?.company_code
    if (!companyCode) return
    try {
      await updateDoc(doc(db, "Companies", companyCode, "Inventory_Lists", editingList.list_id), {
        list_name: editingListForm.name.trim(),
        branch_id: editingListForm.branch_id || null
      })
      setEditingList(null)
      toast.success("창고 상세 정보가 변경되었습니다.")
    } catch (err) {
      toast.error("창고 상세 변경 실패")
    }
  }

  const handleDeleteList = async (listId: string, listName: string) => {
    if (!confirm(`'${listName}' 창고를 정말 삭제하시겠습니까?\n삭제된 창고는 복구할 수 없습니다.`)) return
    const companyCode = appUser?.company_code
    if (!companyCode) return
    try {
      await updateDoc(doc(db, "Companies", companyCode, "Inventory_Lists", listId), {
        is_deleted: true
      })
      toast.success("창고가 삭제되었습니다.")
    } catch (e) {
      toast.error("창고 삭제 실패")
    }
  }

  useEffect(() => {
    if (!db || !appUser?.company_code) return
    const companyCode = appUser.company_code

    const listsQuery = query(
      collection(db, "Companies", companyCode, "Inventory_Lists"), 
      where("is_deleted", "==", false)
    )
    
    const unsubscribe = onSnapshot(listsQuery, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ list_id: doc.id, ...doc.data() })) as any[]
      data.sort((a, b) => a.list_name.localeCompare(b.list_name))
      
      const isHQAuth = appUser.role === 'master' || appUser.role === 'admin' || appUser.branch === 'HQ' || appUser.branch === '본사' || appUser.custom_permissions?.canViewAllBranches
      const filteredData = data.filter(item => {
        // 1. 매핑 지점이 없으면 공용 창고 -> 모든 직원이 다 조회 가능
        if (!item.branch_id) return true
        // 2. 본사 소속 및 대표/마스터 권한은 지점창고도 전부 다 조회 가능
        if (isHQAuth) return true
        // 3. 지사 사용자는 자기 지점과 매핑된 창고만 조회 가능
        return item.branch_id === appUser.branch || item.list_name === appUser.branch
      })
        
      setLists(filteredData)
    }, (error) => {
      console.error("Sidebar lists load error (auth sync delay):", error)
    })

    return () => unsubscribe()
  }, [appUser?.company_code, appUser?.branch, appUser?.role, appUser?.custom_permissions])

  useEffect(() => {
    if (!appUser?.company_code) return
    const isHQAuth = appUser.role === 'master' || appUser.custom_permissions?.canViewAllBranches
    if (!isHQAuth) return

    const loadBranches = async () => {
      try {
        const token = await auth.currentUser?.getIdToken()
        if (!token) return
        const res = await fetch("/api/companies/branches", { 
          headers: { "Authorization": "Bearer " + token } 
        })
        if (res.ok) {
          const data = await res.json()
          const branchList = data.branches || []
          const branchesData = branchList.map((bName: string) => ({
            id: bName,
            name: bName
          }))
          setBranches(branchesData)
        }
      } catch (err) {
        console.warn("Sidebar branches load error via API:", err)
      }
    }
    loadBranches()
  }, [appUser?.company_code, appUser?.role, appUser?.custom_permissions])

  const [isCreateFolderModalOpen, setIsCreateFolderModalOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return
    const companyCode = appUser?.company_code
    if (!companyCode) return
    try {
      await addDoc(collection(db, "Companies", companyCode, "Inventory_Folders"), {
        folder_name: newFolderName.trim(),
        order: folders.length,
        created_at: serverTimestamp()
      })
      toast.success("새 폴더가 추가되었습니다.")
      setNewFolderName("")
      setIsCreateFolderModalOpen(false)
      setIsListsExpanded(true)
    } catch (error) {
      console.error(error)
      toast.error("폴더 생성 실패")
    }
  }

  const handleCreateList = async () => {
    if (!newListName.trim()) return
    const companyCode = appUser?.company_code
    if (!companyCode) return

    const { maxLists } = getPlanLimits(appUser)
    if (lists.length >= maxLists) {
      setUpgradeFeature(`창고 ${maxLists}개 한도 도달`)
      return
    }

    try {
      await addDoc(collection(db, "Companies", companyCode, "Inventory_Lists"), {
        company_code: companyCode,
        list_name: newListName.trim(),
        branch_id: newBranchId || null,
        is_deleted: false,
        created_at: serverTimestamp()
      })
      toast.success("새 창고가 추가되었습니다.")
      setNewListName("")
      setNewBranchId("")
      setIsCreateModalOpen(false)
      setIsListsExpanded(true)
    } catch (error) {
      console.error(error)
      toast.error("창고 생성에 실패했습니다.")
    }
  }

  const handleSaveListName = async (listId: string) => {
    if (!editingListName.trim()) return
    try {
      const companyCode = appUser?.company_code
      if (!companyCode) return
      await updateDoc(doc(db, "Companies", companyCode, "Inventory_Lists", listId), {
        list_name: editingListName.trim()
      })
      setEditingListId(null)
      toast.success("창고 이름이 변경되었습니다.")
    } catch (err) {
      console.error(err)
      toast.error("창고 이름 변경 실패")
    }
  }

  const handleLogout = async () => {
    try {
      const token = localStorage.getItem('cobil_fcm_token');
      if (token && appUser?.uid) {
        const { deleteDoc, doc } = await import("firebase/firestore");
        await deleteDoc(doc(db, "Users", appUser.uid, "fcmTokens", token));
        localStorage.removeItem('cobil_fcm_token');
      }
    } catch (e) {
      console.error("Token cleansing failed:", e);
    }
    await signOut(auth)
    window.location.href = "/"
  }

  // [Phase 8.0] 로컬-퍼스트 옵티미스틱 UI 병합 (Local-First Optimistic UI)
  const optimisticLists = useMemo(() => {
    let result = [...lists];
    
    const relevantPending = pendingQueue.filter(a => a.collectionName === 'Inventory_Lists');
    relevantPending.forEach(action => {
       if (action.type === 'CREATE') {
         result.push({
           list_id: `temp_${action.id}`,
           list_name: action.data.list_name || '',
           branch_id: action.data.branch_id || null,
           is_deleted: action.data.is_deleted || false
         });
       } else if ((action.type === 'UPDATE' || action.type === 'SET') && action.docId) {
         const idx = result.findIndex(r => r.list_id === action.docId);
         if (idx !== -1) {
           result[idx] = { ...result[idx], ...action.data };
         }
       }
    });
    
    // Sort again by list_name
    result.sort((a, b) => (a.list_name || '').localeCompare(b.list_name || ''));
    return result;
  }, [lists, pendingQueue]);

  return {
    appUser,
    currentViewBranchId,
    setCurrentViewBranchId,
    pathname,
    router,
    lists: optimisticLists,
    folders,
    branches,
    apiSettings,
    hasModule,
    hasListPermission,
    globalMenus,
    isWarehouseExpanded,
    setIsWarehouseExpanded,
    editingListId,
    setEditingListId,
    editingListName,
    setEditingListName,
    isListsExpanded,
    setIsListsExpanded,
    isOrdersExpanded,
    setIsOrdersExpanded,
    expandedErpModule,
    setExpandedErpModule,
    toggleErpModule,
    isCreateModalOpen,
    setIsCreateModalOpen,
    newListName,
    setNewListName,
    newBranchId,
    setNewBranchId,
    editingList,
    setEditingList,
    editingListForm,
    setEditingListForm,
    upgradeFeature,
    setUpgradeFeature,
    handleUpdateWarehouse,
    handleDeleteList,
    isCreateFolderModalOpen,
    setIsCreateFolderModalOpen,
    newFolderName,
    setNewFolderName,
    handleCreateFolder,
    handleCreateList,
    handleSaveListName,
    handleLogout
  }
}
