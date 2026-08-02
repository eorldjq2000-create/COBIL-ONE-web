import { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import { useNormalizedPathname } from "@/hooks/useNormalizedPathname"

export function useSidebarUI(lists: any[]) {
  const pathname = useNormalizedPathname()
  const router = useRouter()

  const [isWarehouseExpanded, setIsWarehouseExpanded] = useState(false)
  const [editingListId, setEditingListId] = useState<string | null>(null)
  const [editingListName, setEditingListName] = useState('')
  const [isListsExpanded, setIsListsExpanded] = useState(false)
  const [isOrdersExpanded, setIsOrdersExpanded] = useState(false)
  const [expandedErpModule, setExpandedErpModule] = useState<string | null>(null)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [newListName, setNewListName] = useState("")
  const [newBranchId, setNewBranchId] = useState("")
  const [editingList, setEditingList] = useState<any | null>(null)
  const [editingListForm, setEditingListForm] = useState({ name: "", branch_id: "" })
  const [upgradeFeature, setUpgradeFeature] = useState<string | null>(null)
  const [isCreateFolderModalOpen, setIsCreateFolderModalOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')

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
        if (list.list_id && !list.list_id.startsWith('temp_')) {
          router.prefetch(`/warehouse/lists/${list.list_id}`)
        }
      })
    }
  }, [lists, router])

  useEffect(() => {
    if (typeof window !== "undefined") {
      const currentModule = pathname.split('/')[1]
      const validModules = ["warehouse", "scm", "production", "sales", "finance", "hr", "approval", "collaboration"]
      
      if (validModules.includes(currentModule)) {
        setExpandedErpModule(currentModule)
      } else {
        const saved = localStorage.getItem("cobil_expanded_erp_module")
        if (saved) setExpandedErpModule(saved)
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

  return {
    pathname,
    router,
    isWarehouseExpanded, setIsWarehouseExpanded,
    editingListId, setEditingListId,
    editingListName, setEditingListName,
    isListsExpanded, setIsListsExpanded,
    isOrdersExpanded, setIsOrdersExpanded,
    expandedErpModule, setExpandedErpModule,
    toggleErpModule,
    isCreateModalOpen, setIsCreateModalOpen,
    newListName, setNewListName,
    newBranchId, setNewBranchId,
    editingList, setEditingList,
    editingListForm, setEditingListForm,
    upgradeFeature, setUpgradeFeature,
    isCreateFolderModalOpen, setIsCreateFolderModalOpen,
    newFolderName, setNewFolderName
  }
}
