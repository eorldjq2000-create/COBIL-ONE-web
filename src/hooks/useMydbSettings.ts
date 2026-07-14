"use client"

import { useState, useEffect } from "react"
import { useTheme } from "next-themes"
import { auth, db } from "@/lib/firebase"
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth"
import { doc, updateDoc, serverTimestamp, getDoc } from "firebase/firestore"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { useAuth } from "@/contexts/AuthContext"

export function useMydbSettings() {
  const { theme, setTheme } = useTheme()
  const { appUser } = useAuth()
  const router = useRouter()
  const [copied, setCopied] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState("")

  // Alarm Settings
  const [enableAbnormalQty, setEnableAbnormalQty] = useState(true)
  const [abnormalQtyThreshold, setAbnormalQtyThreshold] = useState(100)
  const [isSavingAlarms, setIsSavingAlarms] = useState(false)

  // Scheduled Plan
  const [scheduledPlan, setScheduledPlan] = useState<string | null>(null)

  // PWA Install State
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false)

  // Password Change State
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [isChangingPassword, setIsChangingPassword] = useState(false)

  // Swipe Sensitivity
  const [swipeSensitivity, setSwipeSensitivity] = useState("medium")

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("swipe_sensitivity") || "medium"
      setSwipeSensitivity(saved)
    }
  }, [])

  const handleSaveSwipeSensitivity = (value: string) => {
    setSwipeSensitivity(value)
    if (typeof window !== "undefined") {
      localStorage.setItem("swipe_sensitivity", value)
      window.dispatchEvent(new Event("swipeSensitivityChanged"))
      toast.success(`스와이프 감도가 변경되었습니다.`)
    }
  }

  const handleInstallClick = async () => {
    const promptEvent = (window as any).deferredPrompt
    if (promptEvent) {
      promptEvent.prompt()
      const { outcome } = await promptEvent.userChoice
      if (outcome === 'accepted') {
        (window as any).deferredPrompt = null
      }
    } else {
      toast.info("자동 설치를 지원하지 않는 기기입니다. 모달창의 안내를 따라주세요.")
    }
  }

  // Fetch initial company settings
  useEffect(() => {
    const fetchCompanySettings = async () => {
      if (!appUser?.company_code) return
      const docRef = doc(db, "Companies", appUser.company_code)
      const docSnap = await getDoc(docRef)
      if (docSnap.exists()) {
        const data = docSnap.data()
        if (data.alarmSettings) {
          setEnableAbnormalQty(data.alarmSettings.enableAbnormalQty ?? true)
          setAbnormalQtyThreshold(data.alarmSettings.abnormalQtyThreshold ?? 100)
        }
        if (data.scheduledPlan) {
          setScheduledPlan(data.scheduledPlan)
        }
      }
    }
    fetchCompanySettings()
  }, [appUser?.company_code])

  const handleSaveAlarmSettings = async () => {
    if (!appUser?.company_code) return
    setIsSavingAlarms(true)
    try {
      await updateDoc(doc(db, "Companies", appUser.company_code), {
        alarmSettings: {
          enableAbnormalQty,
          abnormalQtyThreshold: Number(abnormalQtyThreshold) || 100
        }
      })
      toast.success("알람 설정이 저장되었습니다.")
    } catch (e) {
      console.error(e)
      toast.error("알람 설정 저장에 실패했습니다.")
    } finally {
      setIsSavingAlarms(false)
    }
  }

  const handleCopyCode = () => {
    if (appUser?.company_code) {
      navigator.clipboard.writeText(appUser.company_code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const handleDeleteClick = () => {
    if (!appUser || !auth.currentUser) return
    
    if (appUser.role === "master") {
      setIsDeleteModalOpen(true)
      setDeleteConfirmText("")
    } else {
      const confirmed = window.confirm("정말로 회사를 나가시겠습니까?\n이후 개인 모드로 전환되며 회사 데이터에 접근할 수 없습니다.")
      if (confirmed) {
        executeLeaveCompany()
      }
    }
  }

  const executeLeaveCompany = async () => {
    if (!auth.currentUser || !appUser) return
    setIsDeleting(true)
    try {
      const token = await auth.currentUser.getIdToken()
      const res = await fetch("/api/auth/leave-company", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        }
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || "퇴사 처리에 실패했습니다.")
      }
      toast.success("회사에서 정상적으로 퇴사 처리되었습니다.")
      window.location.href = "/"
    } catch (error: any) {
      console.error(error)
      toast.error(error.message || "퇴사 처리에 실패했습니다.")
    } finally {
      setIsDeleting(false)
    }
  }

  const executeDeleteCompany = async () => {
    if (!auth.currentUser || !appUser?.company_code) return

    setIsDeleting(true)
    try {
      const token = await auth.currentUser.getIdToken()
      const res = await fetch("/api/companies/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` }
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "폐업 처리에 실패했습니다.")

      toast.success("회사가 폐업 처리되었습니다. 개인 모드로 전환됩니다.")
      setIsDeleteModalOpen(false)
      window.location.href = "/"
    } catch (error: any) {
      console.error(error)
      toast.error(error.message || "폐업 처리에 실패했습니다.")
    } finally {
      setIsDeleting(false)
    }
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!auth.currentUser || !auth.currentUser.email) return

    if (newPassword !== confirmPassword) {
      toast.error("새 비밀번호와 재확인 비밀번호가 일치하지 않습니다.")
      return
    }

    const specialCharRegex = /[!@#$%^&*(),.?":{}|<>]/
    if (!specialCharRegex.test(newPassword)) {
      toast.error("새 비밀번호에 특수문자가 최소 1개 이상 포함되어야 합니다.")
      return
    }

    setIsChangingPassword(true)
    try {
      const credential = EmailAuthProvider.credential(auth.currentUser.email, currentPassword)
      await reauthenticateWithCredential(auth.currentUser, credential)
      await updatePassword(auth.currentUser, newPassword)
      
      toast.success("비밀번호가 성공적으로 변경되었습니다.")
      setCurrentPassword("")
      setNewPassword("")
      setConfirmPassword("")
    } catch (error: any) {
      console.error(error)
      if (error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password') {
        toast.error("현재 비밀번호가 일치하지 않습니다.")
      } else {
        toast.error("비밀번호 변경 중 오류가 발생했습니다.")
      }
    } finally {
      setIsChangingPassword(false)
    }
  }

  return {
    theme,
    setTheme,
    appUser,
    router,
    copied,
    isDeleting,
    isDeleteModalOpen,
    setIsDeleteModalOpen,
    deleteConfirmText,
    setDeleteConfirmText,
    enableAbnormalQty,
    setEnableAbnormalQty,
    abnormalQtyThreshold,
    setAbnormalQtyThreshold,
    isSavingAlarms,
    scheduledPlan,
    setScheduledPlan,
    isInstallModalOpen,
    setIsInstallModalOpen,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    isChangingPassword,
    swipeSensitivity,
    handleSaveSwipeSensitivity,
    handleInstallClick,
    handleSaveAlarmSettings,
    handleCopyCode,
    handleDeleteClick,
    executeLeaveCompany,
    executeDeleteCompany,
    handleChangePassword
  }
}
