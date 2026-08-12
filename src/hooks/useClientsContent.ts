"use client"

import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { collection, query, where, onSnapshot } from "firebase/firestore"
import { toast } from "sonner"
import { getPlanLimits } from "@/lib/planLimits"
import { usePagination } from "@/hooks/usePagination"
import { useOcrPreview } from "@/hooks/useOcrPreview"
import { useOptimisticSync } from "@/hooks/useOptimisticSync"
import { useApiClient } from "@/lib/apiClient"
import { isCompanyWideScope, getViewableBranchSet } from '@/utils/permissions'

export interface Client {
  id: string
  client_name: string
  contact: string
  email: string
  company_code: string
  warehouse_ids?: string[]
  _optimistic?: boolean
}

export function useClientsContent() {
  const { appUser, currentViewBranchId } = useAuth()
  const apiFetch = useApiClient();
  const [serverClients, setServerClients] = useState<Client[]>([])
  const clients = useOptimisticSync<Client>(serverClients, 'Clients')
  const [searchTerm, setSearchTerm] = useState("")
  const [isAdding, setIsAdding] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  
  const [sortColumn, setSortColumn] = useState<"client_name" | "contact" | "email">("client_name")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")
  
  const ocrPreview = useOcrPreview()

  // New Client State
  const [newName, setNewName] = useState("")
  const [newContact, setNewContact] = useState("")
  const [newEmail, setNewEmail] = useState("")
  const [newWarehouseIds, setNewWarehouseIds] = useState<string[]>(['ALL'])

  // Edit State
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState("")
  const [editContact, setEditContact] = useState("")
  const [editEmail, setEditEmail] = useState("")
  const [editWarehouseIds, setEditWarehouseIds] = useState<string[]>([])
  
  // Warehouses & Filtering
  const [warehouses, setWarehouses] = useState<{id: string, name: string}[]>([])
  const [selectedWarehouseFilter, setSelectedWarehouseFilter] = useState<string>("ALL")

  const planLimits = getPlanLimits(appUser);
  const hasCustomPermission = appUser?.role === "master" || appUser?.role === "admin" || appUser?.custom_permissions?.canViewClients !== false;

  useEffect(() => {
    if (!appUser?.company_code) return
    const company_code = appUser.company_code

    const q = query(collection(db, "Companies", company_code, "Clients"), where("is_deleted", "==", false))
    const unsubscribe = onSnapshot(q, (snapshot) => {
      let fetched = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Client[]
      
      const isMaster = isCompanyWideScope(appUser?.rank, appUser?.role);
      const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || currentViewBranchId === "HQ";
      
      if (!isMaster || !isHQView) {
        if (isMaster) {
          fetched = fetched.filter(client => {
            const wIds = client.warehouse_ids || ['ALL'];
            if (wIds.includes('ALL')) return true;
            const assignedBranches = warehouses
              .filter(w => wIds.includes(w.id))
              .map(w => w.name.split('] ')[0]?.replace('[', '') || '공통');
            return assignedBranches.includes('공통') || assignedBranches.includes(currentViewBranchId);
          });
        } else {
          const viewable = getViewableBranchSet(appUser?.rank, appUser?.role, appUser?.branch, appUser?.custom_permissions?.allowedBranches);
          fetched = fetched.filter(client => {
            const wIds = client.warehouse_ids || ['ALL'];
            if (wIds.includes('ALL')) return true;
            const assignedBranches = warehouses
              .filter(w => wIds.includes(w.id))
              .map(w => w.name.split('] ')[0]?.replace('[', '') || '공통');
            return assignedBranches.includes('공통') || (viewable !== 'ALL' && assignedBranches.some(b => viewable.has(b)));
          });
        }
      }

      setServerClients(fetched)
    })

    // Fetch Warehouses
    const listsQuery = query(collection(db, "Companies", company_code, "Inventory_Lists"), where("is_deleted", "==", false))
    const unsubLists = onSnapshot(listsQuery, snap => {
      let fetched = snap.docs.map(doc => {
        const data = doc.data()
        const b = data.branch_id || "공통"
        return { 
          id: doc.id, 
          name: `[${b}] ${data.list_name || "이름 없음"}`,
          branch_id: b
        }
      })
      
      const isMaster = isCompanyWideScope(appUser?.rank, appUser?.role);
      const isHQView = !currentViewBranchId || currentViewBranchId === "ALL" || currentViewBranchId === "HQ";
      
      if (!isMaster || !isHQView) {
        if (isMaster) {
          fetched = fetched.filter(list => 
            list.branch_id === "공통" || list.branch_id === currentViewBranchId
          );
        } else {
          const viewable = getViewableBranchSet(appUser?.rank, appUser?.role, appUser?.branch, appUser?.custom_permissions?.allowedBranches);
          fetched = fetched.filter(list => 
            list.branch_id === "공통" || (viewable !== 'ALL' && viewable.has(list.branch_id))
          );
        }
      }
      
      const getPriority = (branchId: string) => {
        if (branchId === '공통' || branchId === '공용') return 1;
        if (branchId === '본사' || branchId === 'HQ') return 2;
        return 3;
      };

      fetched.sort((a, b) => {
        const pA = getPriority(a.branch_id);
        const pB = getPriority(b.branch_id);
        if (pA !== pB) return pA - pB;
        if (pA === 3 && a.branch_id !== b.branch_id) {
          return a.branch_id.localeCompare(b.branch_id);
        }
        const aName = a.name.split('] ')[1] || a.name;
        const bName = b.name.split('] ')[1] || b.name;
        return aName.localeCompare(bName);
      });
      setWarehouses(fetched)
    })

    return () => {
      unsubscribe()
      unsubLists()
    }
  }, [appUser?.company_code, appUser?.rank, appUser?.role, appUser?.branch, currentViewBranchId])

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault()
    const company_code = appUser?.company_code
    if (!newName.trim() || !company_code) return
    if (isSubmitting) return
    setIsSubmitting(true)

    try {
      const res = await apiFetch("/api/scm/clients", {
        method: "POST",
        body: JSON.stringify({
          client_name: newName.trim(),
          contact: newContact.trim(),
          email: newEmail.trim(),
          warehouse_ids: newWarehouseIds
        })
      })

      if (!res.ok) throw new Error("API 오류")
      toast.success("거래처가 추가되었습니다.")
      setIsAdding(false)
      setNewName("")
      setNewContact("")
      setNewEmail("")
      setNewWarehouseIds(['ALL'])
      ocrPreview.clearPreview()
    } catch (error) {
      console.error(error)
      toast.error("거래처 추가에 실패했습니다.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleToggleAdding = () => {
    if (isAdding) ocrPreview.clearPreview();
    setIsAdding(!isAdding);
  }

  const handleDeleteClient = async (id: string, name: string) => {
    if (!confirm(`${name} 거래처를 삭제하시겠습니까?`)) return
    const company_code = appUser?.company_code
    if (!company_code) return
    try {
      const res = await apiFetch(`/api/scm/clients/${id}`, {
        method: "DELETE"
      })

      if (!res.ok) throw new Error("API 오류")
      toast.success("삭제되었습니다.")
    } catch (error) {
      console.error(error)
      toast.error("삭제에 실패했습니다.")
    }
  }

  const startEdit = (client: Client) => {
    setEditingId(client.id)
    setEditName(client.client_name)
    setEditContact(client.contact || "")
    setEditEmail(client.email || "")
    setEditWarehouseIds(client.warehouse_ids || ['ALL'])
  }

  const saveEdit = async (id: string) => {
    if (!editName.trim()) return
    const company_code = appUser?.company_code
    if (!company_code) return
    if (isSubmitting) return
    setIsSubmitting(true)
    try {
      const res = await apiFetch(`/api/scm/clients/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          client_name: editName.trim(),
          contact: editContact.trim(),
          email: editEmail.trim(),
          warehouse_ids: editWarehouseIds
        })
      })

      if (!res.ok) throw new Error("API 오류")
      toast.success("거래처 정보가 수정되었습니다.")
      setEditingId(null)
    } catch (error) {
      console.error(error)
      toast.error("수정에 실패했습니다.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const filteredClients = clients.filter(c => {
    let matchesWarehouse = false;
    if (selectedWarehouseFilter === "ALL") {
      matchesWarehouse = true;
    } else if (selectedWarehouseFilter === "SHARED") {
      matchesWarehouse = (c.warehouse_ids || ['ALL']).includes('ALL');
    } else {
      matchesWarehouse = (c.warehouse_ids || ['ALL']).includes('ALL') || (c.warehouse_ids || []).includes(selectedWarehouseFilter);
    }

    const matchesSearch = c.client_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          c.contact?.includes(searchTerm) ||
                          c.email?.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesWarehouse && matchesSearch;
  })

  const sortedClients = [...filteredClients].sort((a, b) => {
    const aVal = a[sortColumn] || ""
    const bVal = b[sortColumn] || ""
    if (sortDirection === "asc") return aVal.localeCompare(bVal)
    return bVal.localeCompare(aVal)
  })

  const pagination = usePagination(sortedClients, 20)

  const handleSort = (column: "client_name" | "contact" | "email") => {
    if (sortColumn === column) {
      setSortDirection(prev => prev === "asc" ? "desc" : "asc")
    } else {
      setSortColumn(column)
      setSortDirection("asc")
    }
  }

  return {
    appUser,
    planLimits,
    hasCustomPermission,
    searchTerm,
    setSearchTerm,
    isAdding,
    isSubmitting,
    sortColumn,
    sortDirection,
    handleSort,
    ocrPreview,
    newName,
    setNewName,
    newContact,
    setNewContact,
    newEmail,
    setNewEmail,
    newWarehouseIds,
    setNewWarehouseIds,
    editingId,
    setEditingId,
    editName,
    setEditName,
    editContact,
    setEditContact,
    editEmail,
    setEditEmail,
    editWarehouseIds,
    setEditWarehouseIds,
    warehouses,
    selectedWarehouseFilter,
    setSelectedWarehouseFilter,
    handleAddClient,
    handleToggleAdding,
    handleDeleteClient,
    startEdit,
    saveEdit,
    pagination,
    sortedClients
  }
}
