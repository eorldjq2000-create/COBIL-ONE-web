"use client"

import { useEffect, useState } from "react"
import { collection, query, onSnapshot, where, orderBy, limit } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { Megaphone, X } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext";

interface Notice {
  id: string
  title: string
  content: string
  is_global: boolean
  created_at: any
}

export default function NoticeBanner() {
    const { t } = useLanguage();
  const { appUser } = useAuth()
  const [notice, setNotice] = useState<Notice | null>(null)
  const [isVisible, setIsVisible] = useState(true)

  useEffect(() => {
    if (!db || !appUser?.company_code) return
    const company_code = appUser.company_code
    
    try {
      const q = query(
        collection(db, "Companies", company_code, "Notices"),
        where("is_global", "==", true)
      )

      const unsubscribe = onSnapshot(q, (snapshot) => {
        if (!snapshot.empty) {
          let data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as Notice[]
          data.sort((a, b) => {
            const timeA = a.created_at?.toMillis() || 0
            const timeB = b.created_at?.toMillis() || 0
            return timeB - timeA
          })
          setNotice(data[0])
          setIsVisible(true)
        } else {
          setNotice(null)
        }
      }, (error) => {
        console.error("Notice banner error:", error)
      })
      return () => unsubscribe()
    } catch (e) {
      console.error(e)
    }
  }, [appUser?.company_code])

  if (!notice || !isVisible) return null

  return (
    <div className="bg-red-600 text-white px-4 py-2 flex items-center justify-between shadow-md relative z-50">
      <div className="flex items-center gap-2 overflow-hidden w-full max-w-6xl mx-auto">
        <Megaphone className="w-5 h-5 shrink-0 animate-pulse" />
        <span className="font-bold shrink-0">{t('[전체공지]')}</span>
        <span className="truncate font-medium">{notice.title}</span>
      </div>
      <button onClick={() => setIsVisible(false)} className="p-1 hover:bg-red-700 rounded-full transition-colors shrink-0">
        <X className="w-4 h-4" />
      </button>
    </div>
  )
}
