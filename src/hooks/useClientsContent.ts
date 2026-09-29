"use client"

import { useState } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { getPlanLimits } from "@/lib/planLimits"
import { usePagination } from "@/hooks/usePagination"
import { useOcrPreview } from "@/hooks/useOcrPreview"
import { useOptimisticSync } from "@/hooks/useOptimisticSync"
import { useApiClient } from "@/lib/apiClient"
import type { Client } from "./clients/types"
import { useClientsData } from "./clients/useClientsData"
import { useClientMutations } from "./clients/useClientMutations"
import { hasPermission } from "@/utils/permissions"

export type { Client } from "./clients/types"

export function useClientsContent() {
  const { appUser, currentViewBranchId } = useAuth()
  const apiFetch = useApiClient()
  
  const { serverClients, warehouses } = useClientsData({
    company_code: appUser?.company_code,
    rank: appUser?.rank,
    role: appUser?.role,
    branch: appUser?.branch,
    allowedBranches: appUser?.custom_permissions?.allowedBranches,
    currentViewBranchId
  })

  const clients = useOptimisticSync<Client>(serverClients, 'Clients')
  const [searchTerm, setSearchTerm] = useState("")
  const [sortColumn, setSortColumn] = useState<"client_name" | "contact" | "email">("client_name")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")
  const [selectedWarehouseFilter, setSelectedWarehouseFilter] = useState<string>("ALL")
  
  const ocrPreview = useOcrPreview()

  const mutations = useClientMutations({
    company_code: appUser?.company_code,
    apiFetch,
    clearOcrPreview: ocrPreview.clearPreview
  })

  const planLimits = getPlanLimits(appUser)
  const hasCustomPermission = hasPermission(appUser, 'canViewSales') && hasPermission(appUser, 'canViewClients')

  const filteredClients = clients.filter(c => {
    let matchesWarehouse = false
    if (selectedWarehouseFilter === "ALL") {
      matchesWarehouse = true
    } else if (selectedWarehouseFilter === "SHARED") {
      matchesWarehouse = (c.warehouse_ids || ['ALL']).includes('ALL')
    } else {
      matchesWarehouse = (c.warehouse_ids || ['ALL']).includes('ALL') || (c.warehouse_ids || []).includes(selectedWarehouseFilter)
    }

    const matchesSearch = c.client_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          c.contact?.includes(searchTerm) ||
                          c.email?.toLowerCase().includes(searchTerm.toLowerCase())
    return matchesWarehouse && matchesSearch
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
    isAdding: mutations.isAdding,
    isSubmitting: mutations.isSubmitting,
    sortColumn,
    sortDirection,
    handleSort,
    ocrPreview,
    newName: mutations.newName,
    setNewName: mutations.setNewName,
    newContact: mutations.newContact,
    setNewContact: mutations.setNewContact,
    newEmail: mutations.newEmail,
    setNewEmail: mutations.setNewEmail,
    newWarehouseIds: mutations.newWarehouseIds,
    setNewWarehouseIds: mutations.setNewWarehouseIds,
    editingId: mutations.editingId,
    setEditingId: mutations.setEditingId,
    editName: mutations.editName,
    setEditName: mutations.setEditName,
    editContact: mutations.editContact,
    setEditContact: mutations.setEditContact,
    editEmail: mutations.editEmail,
    setEditEmail: mutations.setEditEmail,
    editWarehouseIds: mutations.editWarehouseIds,
    setEditWarehouseIds: mutations.setEditWarehouseIds,
    warehouses,
    selectedWarehouseFilter,
    setSelectedWarehouseFilter,
    handleAddClient: mutations.handleAddClient,
    handleToggleAdding: mutations.handleToggleAdding,
    handleDeleteClient: mutations.handleDeleteClient,
    startEdit: mutations.startEdit,
    saveEdit: mutations.saveEdit,
    pagination,
    sortedClients
  }
}
