"use client"

import { useState } from "react"
import { toast } from "sonner"
import type { Client } from "./types"

interface UseClientMutationsParams {
  company_code?: string | null
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>
  clearOcrPreview: () => void
}

export function useClientMutations({
  company_code,
  apiFetch,
  clearOcrPreview
}: UseClientMutationsParams) {
  const [isAdding, setIsAdding] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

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

  const handleAddClient = async (e: React.FormEvent) => {
    e.preventDefault()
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
      clearOcrPreview()
    } catch (error) {
      console.error(error)
      toast.error("거래처 추가에 실패했습니다.")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleToggleAdding = () => {
    if (isAdding) clearOcrPreview()
    setIsAdding(!isAdding)
  }

  const handleDeleteClient = async (id: string, name: string) => {
    if (!confirm(`${name} 거래처를 삭제하시겠습니까?`)) return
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

  return {
    isAdding,
    setIsAdding,
    isSubmitting,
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
    handleAddClient,
    handleToggleAdding,
    handleDeleteClient,
    startEdit,
    saveEdit
  }
}
