"use client"

import { useState, useEffect } from "react"
import { doc, getDoc } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { toast } from "sonner"
import { useAuth } from "@/contexts/AuthContext"
import { useApiClient } from "@/lib/apiClient"

export function useAlarmSettings() {
  const { appUser } = useAuth()
  const apiFetch = useApiClient()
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
    const thresholdNum = Number(abnormalQtyThreshold)
    if (!Number.isInteger(thresholdNum) || thresholdNum < 1 || thresholdNum > 1000000) {
      toast.error("비정상 수량 임계값은 1 ~ 1,000,000 사이의 정수여야 합니다.")
      return
    }
    setIsSavingAlarms(true)
    try {
      const res = await apiFetch("/api/settings/alarms", {
        method: "POST",
        body: JSON.stringify({
          enableAbnormalQty: Boolean(enableAbnormalQty),
          abnormalQtyThreshold: thresholdNum,
        }),
      })
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || "알람 설정 저장에 실패했습니다.")
      }
      toast.success("알람 설정이 저장되었습니다.")
    } catch (e: any) {
      console.error(e)
      toast.error(e.message || "알람 설정 저장에 실패했습니다.")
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
