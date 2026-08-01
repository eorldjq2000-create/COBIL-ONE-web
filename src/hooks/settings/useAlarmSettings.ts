"use client"

import { useState, useEffect } from "react"
import { doc, updateDoc, getDoc } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { toast } from "sonner"
import { useAuth } from "@/contexts/AuthContext"

export function useAlarmSettings() {
  const { appUser } = useAuth()
  const [enableAbnormalQty, setEnableAbnormalQty] = useState(true)
  const [abnormalQtyThreshold, setAbnormalQtyThreshold] = useState(100)
  const [isSavingAlarms, setIsSavingAlarms] = useState(false)
  const [scheduledPlan, setScheduledPlan] = useState<string | null>(null)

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

  return {
    enableAbnormalQty,
    setEnableAbnormalQty,
    abnormalQtyThreshold,
    setAbnormalQtyThreshold,
    isSavingAlarms,
    handleSaveAlarmSettings,
    scheduledPlan,
    setScheduledPlan
  }
}
