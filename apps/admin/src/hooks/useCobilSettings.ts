"use client"

import { useState, useEffect } from "react"
import { useTheme } from "next-themes"
import { useAuth } from "@/contexts/AuthContext"
import { auth, db } from "@/lib/firebase"
import { 
  doc, updateDoc, getDocs, collection, query, where, 
  writeBatch, serverTimestamp, getDoc, onSnapshot 
} from "firebase/firestore"
import { EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "firebase/auth"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { logAdminAction } from "@/lib/auditLogger"

export function useCobilSettings() {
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

  // Pricing Settings
  const [priceCore, setPriceCore] = useState(10000)
  const [discountCore, setDiscountCore] = useState(0)

  const [priceScm, setPriceScm] = useState(20000)
  const [discountScm, setDiscountScm] = useState(0)

  const [priceFinance, setPriceFinance] = useState(30000)
  const [discountFinance, setDiscountFinance] = useState(0)

  const [priceSales, setPriceSales] = useState(20000)
  const [discountSales, setDiscountSales] = useState(0)

  const [priceProduction, setPriceProduction] = useState(25000)
  const [discountProduction, setDiscountProduction] = useState(0)

  const [priceHr, setPriceHr] = useState(20000)
  const [discountHr, setDiscountHr] = useState(0)

  const [priceApproval, setPriceApproval] = useState(15000)
  const [discountApproval, setDiscountApproval] = useState(0)

  // AI Token Pricing
  const [pricePerToken, setPricePerToken] = useState(1.5)
  const [discountToken1k, setDiscountToken1k] = useState(10)
  const [discountToken3k, setDiscountToken3k] = useState(20)
  const [discountToken5k, setDiscountToken5k] = useState(30)

  const [globalDiscount, setGlobalDiscount] = useState(0)
  const [isSavingPricing, setIsSavingPricing] = useState(false)



  const applyGlobalDiscount = () => {
    setDiscountCore(globalDiscount)
    setDiscountScm(globalDiscount)
    setDiscountFinance(globalDiscount)
    setDiscountSales(globalDiscount)
    setDiscountProduction(globalDiscount)
    setDiscountHr(globalDiscount)
    setDiscountApproval(globalDiscount)
    toast.success(`모든 모듈에 ${globalDiscount}% 할인이 일괄 적용되었습니다. (저장 버튼을 눌러야 반영됩니다)`)
  }

  // Fetch initial SystemSettings
  useEffect(() => {
    if (!appUser) return
    
    // Fetch Pricing
    const pricingRef = doc(db, 'SystemConfig', 'Pricing')
    const unsubscribePricing = onSnapshot(pricingRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data()
        setPriceCore(data.priceCore ?? 10000)
        setDiscountCore(data.discountCore ?? 0)
        setPriceScm(data.priceScm ?? 20000)
        setDiscountScm(data.discountScm ?? 0)
        setPriceFinance(data.priceFinance ?? 30000)
        setDiscountFinance(data.discountFinance ?? 0)
        setPriceSales(data.priceSales ?? 20000)
        setDiscountSales(data.discountSales ?? 0)
        setPriceProduction(data.priceProduction ?? 25000)
        setDiscountProduction(data.discountProduction ?? 0)
        setPriceHr(data.priceHr ?? 20000)
        setDiscountHr(data.discountHr ?? 0)
        setPriceApproval(data.priceApproval ?? 15000)
        setDiscountApproval(data.discountApproval ?? 0)
        setPricePerToken(data.pricePerToken ?? 1.5)
        setDiscountToken1k(data.discountToken1k ?? 10)
        setDiscountToken3k(data.discountToken3k ?? 20)
        setDiscountToken5k(data.discountToken5k ?? 30)
      }
    })
    
    return () => {
      unsubscribePricing()
    }
  }, [appUser])

  const handleSavePricing = async () => {
    setIsSavingPricing(true)
    try {
      const token = await auth.currentUser?.getIdToken()
      const pricingData = {
        priceCore: Number(priceCore),
        discountCore: Number(discountCore),
        priceScm: Number(priceScm),
        discountScm: Number(discountScm),
        priceFinance: Number(priceFinance),
        discountFinance: Number(discountFinance),
        priceSales: Number(priceSales),
        discountSales: Number(discountSales),
        priceProduction: Number(priceProduction),
        discountProduction: Number(discountProduction),
        priceHr: Number(priceHr),
        discountHr: Number(discountHr),
        priceApproval: Number(priceApproval),
        discountApproval: Number(discountApproval),
        pricePerToken: Number(pricePerToken),
        discountToken1k: Number(discountToken1k),
        discountToken3k: Number(discountToken3k),
        discountToken5k: Number(discountToken5k),
      }
      
      const res = await fetch('/api/admin/pricing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(pricingData)
      })

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || '요금제 설정 저장에 실패했습니다.')
      }

      toast.success('요금제 설정이 저장되었습니다.')
    } catch (e: any) {
      console.error(e)
      toast.error(e.message || '요금제 설정 저장에 실패했습니다.')
    } finally {
      setIsSavingPricing(false)
    }
  }



  // PWA Install State
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false)

  // Password Update State
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false)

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
      const companyCode = appUser.company_code
      
      await updateDoc(doc(db, "Companies", companyCode), {
        status: "DELETED",
        deleted_at: serverTimestamp()
      })

      const usersQuery = query(collection(db, "Users"), where("company_code", "==", companyCode))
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
    priceCore,
    setPriceCore,
    discountCore,
    setDiscountCore,
    priceScm,
    setPriceScm,
    discountScm,
    setDiscountScm,
    priceFinance,
    setPriceFinance,
    discountFinance,
    setDiscountFinance,
    priceSales,
    setPriceSales,
    discountSales,
    setDiscountSales,
    priceProduction,
    setPriceProduction,
    discountProduction,
    setDiscountProduction,
    priceHr,
    setPriceHr,
    discountHr,
    setDiscountHr,
    priceApproval,
    setPriceApproval,
    discountApproval,
    setDiscountApproval,
    pricePerToken,
    setPricePerToken,
    discountToken1k,
    setDiscountToken1k,
    discountToken3k,
    setDiscountToken3k,
    discountToken5k,
    setDiscountToken5k,
    globalDiscount,
    setGlobalDiscount,
    isSavingPricing,
    applyGlobalDiscount,
    handleSavePricing,
    isInstallModalOpen,
    setIsInstallModalOpen,
    isPasswordModalOpen,
    setIsPasswordModalOpen,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    isUpdatingPassword,
    handleInstallClick,
    handleSaveAlarmSettings,
    handleCopyCode,
    handleDeleteClick,
    executeLeaveCompany,
    executeDeleteCompany,
    handleOpenPasswordModal,
    handleUpdatePassword
  }
}
