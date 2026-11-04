"use client"

import { useState } from "react"
import { auth } from "@/lib/firebase"
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth"
import { toast } from "sonner"

export function usePasswordSettings() {
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false)

  const handleOpenPasswordModal = () => {
    setIsPasswordModalOpen(true)
    setCurrentPassword("")
    setNewPassword("")
    setConfirmPassword("")
  }

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!auth.currentUser?.email) return
    if (newPassword !== confirmPassword) {
      toast.error("새 비밀번호가 서로 일치하지 않습니다.")
      return
    }
    if (newPassword.length < 6) {
      toast.error("새 비밀번호는 6자리 이상이어야 합니다.")
      return
    }
    setIsUpdatingPassword(true)
    try {
      const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPassword)
      await reauthenticateWithCredential(auth.currentUser, credential)
      await updatePassword(auth.currentUser, newPassword)
      toast.success("비밀번호가 성공적으로 변경되었습니다.")
      setIsPasswordModalOpen(false)
    } catch (error: any) {
      console.error(error)
      if (error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password') {
        toast.error("현재 비밀번호가 올바르지 않습니다.")
      } else {
        toast.error("비밀번호 변경에 실패했습니다.")
      }
    } finally {
      setIsUpdatingPassword(false)
    }
  }

  return {
    isPasswordModalOpen, setIsPasswordModalOpen,
    currentPassword, setCurrentPassword,
    newPassword, setNewPassword,
    confirmPassword, setConfirmPassword,
    isUpdatingPassword,
    handleOpenPasswordModal, handleUpdatePassword
  }
}
