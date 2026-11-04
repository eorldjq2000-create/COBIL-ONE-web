"use client"

import { useState, useEffect } from "react"
import { auth, db } from "@/lib/firebase"
import { 
  doc, updateDoc, getDocs, collection, query, where, 
  writeBatch, serverTimestamp, getDoc 
} from "firebase/firestore"
import { toast } from "sonner"

export function useCompanyMembershipSettings(appUser: any) {
  const [copied, setCopied] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState("")

  const [enableAbnormalQty, setEnableAbnormalQty] = useState(true)
  const [abnormalQtyThreshold, setAbnormalQtyThreshold] = useState(100)
  const [isSavingAlarms, setIsSavingAlarms] = useState(false)

  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false)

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

  useEffect(() => {
    const fetchCompanySettings = async () => {
      if (!appUser?.company_code) return
      const docRef = doc(db, "Companies", appUser.company_code)
      const docSnap = await getDoc(docRef)
      if (docSnap.exists() && docSnap.data().alarmSettings) {
        const settings = docSnap.data().alarmSettings
        setEnableAbnormalQty(settings.enableAbnormalQty ?? true)
        setAbnormalQtyThreshold(settings.abnormalQtyThreshold ?? 100)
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
      const uid = auth.currentUser.uid
      await updateDoc(doc(db, "Users", uid), {
        company_code: null,
        company_name: null,
        role: "personal",
        planType: "PERSONAL",
        permission_level: 0
      })
      toast.success("회사에서 정상적으로 퇴사 처리되었습니다.")
      window.location.href = "/"
    } catch (error: any) {
      console.error(error)
      toast.error("퇴사 처리에 실패했습니다.")
    } finally {
      setIsDeleting(false)
    }
  }

  const executeDeleteCompany = async () => {
    if (!auth.currentUser || !appUser?.company_code) return
    setIsDeleting(true)
    try {
      const company_code = appUser.company_code
      await updateDoc(doc(db, "Companies", company_code), {
        status: "DELETED",
        deleted_at: serverTimestamp()
      })
      const usersQuery = query(collection(db, "Users"), where("company_code", "==", company_code))
      const usersSnap = await getDocs(usersQuery)
      const batch = writeBatch(db)
      usersSnap.forEach((userDoc) => {
        batch.update(userDoc.ref, {
          company_code: null,
          company_name: null,
          role: "personal",
          planType: "PERSONAL",
          permission_level: 0
        })
      })
      await batch.commit()
      toast.success("회사가 폐업 처리되었습니다. 개인 모드로 전환됩니다.")
      setIsDeleteModalOpen(false)
      window.location.href = "/"
    } catch (error: any) {
      console.error(error)
      toast.error("폐업 처리에 실패했습니다.")
    } finally {
      setIsDeleting(false)
    }
  }

  return {
    copied, isDeleting, isDeleteModalOpen, setIsDeleteModalOpen,
    deleteConfirmText, setDeleteConfirmText,
    enableAbnormalQty, setEnableAbnormalQty,
    abnormalQtyThreshold, setAbnormalQtyThreshold,
    isSavingAlarms, isInstallModalOpen, setIsInstallModalOpen,
    handleInstallClick, handleSaveAlarmSettings, handleCopyCode,
    handleDeleteClick, executeLeaveCompany, executeDeleteCompany
  }
}
