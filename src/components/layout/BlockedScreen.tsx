"use client"

import React from "react"
import { AlertTriangle, LogOut } from "lucide-react"
import { auth } from "@/lib/firebase"
import { signOut } from "firebase/auth"
import { useLanguage } from "@/contexts/LanguageContext"

interface BlockedScreenProps {
  blockReason: string | null
}

export default function BlockedScreen({ blockReason }: BlockedScreenProps) {
  const { t } = useLanguage()

  const handleLogout = async () => {
    try {
      const token = localStorage.getItem('cobil_fcm_token')
      if (token && auth.currentUser) {
        const { deleteDoc, doc } = await import("firebase/firestore")
        const { db } = await import("@/lib/firebase")
        await deleteDoc(doc(db, "Users", auth.currentUser.uid, "fcmTokens", token))
        localStorage.removeItem('cobil_fcm_token')
      }
    } catch (e) {
      console.error("Token cleansing failed:", e)
    }
    await signOut(auth)
    // 로그아웃 및 차단 해제 시 전체 세션 및 클라이언트 상태 초기화를 위해 전체 새로고침 유지
    window.location.href = "/"
  }

  return (
    <div className="min-h-screen bg-neutral-900 text-white flex items-center justify-center p-4">
      <div className="bg-neutral-800 border border-neutral-700 rounded-2xl p-8 max-w-md w-full text-center space-y-4">
        <div className="w-16 h-16 bg-red-500/10 text-red-500 rounded-full flex items-center justify-center mx-auto">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold">{t('서비스 이용이 일시 정지되었습니다')}</h2>
        <p className="text-sm text-neutral-400 leading-relaxed">
          {blockReason || "기업 라이선스가 만료되었거나 인원 한도를 초과하였습니다. 관리자에게 문의하거나 요금제를 변경해주세요."}
        </p>
        <button
          onClick={handleLogout}
          className="w-full py-3 bg-neutral-900 hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
        >
          <LogOut className="w-5 h-5" />
          {t('로그아웃')}
        </button>
      </div>
    </div>
  )
}
