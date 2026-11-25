"use client"

import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { getPlanLimits } from "@/lib/planLimits"
import { db } from "@/lib/firebase"
import { collection, query, where, onSnapshot } from "firebase/firestore"
import { isLocalInstallMode } from "@/lib/local/localMode"
import { AlertCircle, X, ChevronRight } from "lucide-react"
import Link from "next/link"
import { useLanguage } from "@/contexts/LanguageContext";
import { subscribeScoped } from "@/lib/branch/clientScope";

export default function LimitWarningBanner() {
    const { t } = useLanguage();
  const { appUser } = useAuth()
  const [isVisible, setIsVisible] = useState(true)
  const [warningMessage, setWarningMessage] = useState("")

  useEffect(() => {
    if (isLocalInstallMode() || !db || !appUser || !appUser.company_code || appUser.planType === 'COMPANY_UNLIMITED') return

    const { maxLists, maxStaff } = getPlanLimits(appUser)
    
    // Check Lists
    const qLists = query(collection(db, "Companies", appUser.company_code, "Inventory_Lists"), where("is_deleted", "==", false))
    const unSubLists = subscribeScoped(qLists, (snap) => {
      const listsCount = snap.size
      if (maxLists < 999 && listsCount >= maxLists * 0.8 && listsCount <= maxLists) {
        setWarningMessage(`창고 생성 한도에 임박했습니다 (${listsCount}/${maxLists}). 추가 창고가 필요하신가요?`)
        setIsVisible(true)
      }
    }, (error) => {
      console.error("LimitWarningBanner lists load error:", error)
    })

    // Check Staff - API로 호출하여 권한 오류 방지
    let unSubUsers = () => {};
    if (maxStaff < 9999) {
      const qUsers = query(collection(db, "Users"), where("company_code", "==", appUser.company_code))
      unSubUsers = onSnapshot(qUsers, (snap) => {
        const staffCount = snap.size
        if (staffCount >= maxStaff * 0.8 && staffCount <= maxStaff) {
          setWarningMessage(`직원 초대 한도에 임박했습니다 (${staffCount}/${maxStaff}). 팀원이 더 필요하신가요?`)
          setIsVisible(true)
        }
      }, (error) => {
        console.error("LimitWarningBanner users load error:", error)
      })
    }

    return () => {
      unSubLists()
      unSubUsers()
    }
  }, [appUser])

  if (!warningMessage || !isVisible || appUser?.role !== 'master') return null

  return (
    <div className="bg-amber-50 dark:bg-amber-900/30 border-b border-amber-200 dark:border-amber-800/50 px-4 py-3 flex items-center justify-between animate-in slide-in-from-top-full duration-500">
      <div className="flex items-center gap-3">
        <div className="bg-amber-100 dark:bg-amber-800/50 p-1.5 rounded-full text-amber-600 dark:text-amber-400">
          <AlertCircle className="w-4 h-4" />
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
          <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
            {warningMessage}
          </p>
          <Link href="/billing" className="text-sm font-bold text-blue-600 dark:text-blue-400 flex items-center hover:underline">
            {t('요금제 업그레이드')}<ChevronRight className="w-3 h-3 ml-0.5" />
          </Link>
        </div>
      </div>
      <button 
        onClick={() => setIsVisible(false)}
        className="p-1.5 text-amber-700 dark:text-amber-300 hover:bg-amber-200/50 dark:hover:bg-amber-800/50 rounded-lg transition-colors ml-4 shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  )
}
