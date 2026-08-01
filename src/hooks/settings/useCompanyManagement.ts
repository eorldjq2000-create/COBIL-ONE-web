"use client"

import { useState } from "react"
import { toast } from "sonner"
import { useAuth } from "@/contexts/AuthContext"
import { useRouter } from "next/navigation"

export function useCompanyManagement() {
  const { appUser } = useAuth()
  const router = useRouter()
  
  const [isDeleting, setIsDeleting] = useState(false)
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState("")

  const handleDeleteClick = () => {
    setIsDeleteModalOpen(true)
    setDeleteConfirmText("")
  }

  const executeLeaveCompany = async () => {
    if (!appUser?.company_code || !appUser?.uid) return
    setIsDeleting(true)

    try {
      const res = await fetch('/api/auth/leave-company', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "퇴사 처리에 실패했습니다.")

      toast.success("회사에서 성공적으로 퇴사했습니다.")
      setIsDeleteModalOpen(false)
      
      // Update local state or trigger a reload to reflect "individual mode"
      window.location.href = '/dashboard'
    } catch (error: any) {
      console.error(error)
      toast.error(error.message || "퇴사 처리에 실패했습니다.")
    } finally {
      setIsDeleting(false)
    }
  }

  const executeDeleteCompany = async () => {
    if (!appUser?.company_code) return
    setIsDeleting(true)

    try {
      const res = await fetch('/api/companies/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ company_code: appUser.company_code })
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "폐업 처리에 실패했습니다.")

      toast.success("회사가 폐업 처리되었습니다. 개인 모드로 전환됩니다.")
      setIsDeleteModalOpen(false)
      window.location.href = '/dashboard'
    } catch (error: any) {
      console.error(error)
      toast.error(error.message || "폐업 처리에 실패했습니다.")
    } finally {
      setIsDeleting(false)
    }
  }

  return {
    isDeleting, setIsDeleting,
    isDeleteModalOpen, setIsDeleteModalOpen,
    deleteConfirmText, setDeleteConfirmText,
    handleDeleteClick,
    executeLeaveCompany,
    executeDeleteCompany
  }
}
