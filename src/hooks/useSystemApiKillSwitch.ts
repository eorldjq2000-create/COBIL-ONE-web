"use client"

import { useState, useEffect } from 'react'
import { db } from '@/lib/firebase'
import { doc, onSnapshot } from 'firebase/firestore'
import { isLocalInstallMode } from '@/lib/local/localMode'

export interface KillSwitchState {
  ml_demand_sensing: boolean
  dhl_tracking: boolean
  popbill_tax: boolean
  codef_finance: boolean
  document_ai_ocr: boolean
}

export function useSystemApiKillSwitch() {
  const [killSwitches, setKillSwitches] = useState<KillSwitchState>({
    ml_demand_sensing: true,
    dhl_tracking: true,
    popbill_tax: true,
    codef_finance: true,
    document_ai_ocr: true,
  })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (isLocalInstallMode() || !db) {
      setLoading(false);
      return;
    }
    // System_Config/MasterAPIs 실시간 구독 (Cleanup 보장)
    const masterDocRef = doc(db, 'System_Config', 'MasterAPIs')
    const unsubscribe = onSnapshot(
      masterDocRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data()
          setKillSwitches({
            ml_demand_sensing: data.kill_switches?.ml_demand_sensing ?? true,
            dhl_tracking: data.kill_switches?.dhl_tracking ?? true,
            popbill_tax: data.kill_switches?.popbill_tax ?? true,
            codef_finance: data.kill_switches?.codef_finance ?? true,
            document_ai_ocr: data.kill_switches?.document_ai_ocr ?? true,
          })
        }
        setLoading(false)
      },
      (err) => {
        // permission-denied 또는 비인증 상태 시 기본값 유지하며 조용히 처리
        if (err?.code !== 'permission-denied') {
          console.warn('KillSwitch onSnapshot info:', err?.message || err);
        }
        setLoading(false);
      }
    )

    return () => unsubscribe()
  }, [])

  return { killSwitches, loading }
}
