"use client"

import React, { createContext, useContext } from 'react'
import { useSystemApiKillSwitch, KillSwitchState } from '@/hooks/useSystemApiKillSwitch'
import SystemMaintenanceModal from '@/components/common/SystemMaintenanceModal'

interface SystemStatusContextType {
  killSwitches: KillSwitchState
  loading: boolean
}

const SystemStatusContext = createContext<SystemStatusContextType>({
  killSwitches: {
    ml_demand_sensing: true,
    dhl_tracking: true,
    popbill_tax: true,
    codef_finance: true,
    document_ai_ocr: true,
  },
  loading: true,
})

export function SystemStatusProvider({ children }: { children: React.ReactNode }) {
  const { killSwitches, loading } = useSystemApiKillSwitch()
  const [maintenanceApi, setMaintenanceApi] = React.useState<string | null>(null)

  // 킬스위치가 하나라도 꺼지면 실시간 팝업 감지
  React.useEffect(() => {
    if (loading) return
    if (!killSwitches.ml_demand_sensing) setMaintenanceApi('GCP ML 수요예측 API')
    else if (!killSwitches.dhl_tracking) setMaintenanceApi('DHL/FedEx 물류 Tracking API')
    else if (!killSwitches.popbill_tax) setMaintenanceApi('팝빌 전자세금계산서 API')
    else if (!killSwitches.codef_finance) setMaintenanceApi('코드에프 금융 스크래핑 API')
    else setMaintenanceApi(null)
  }, [killSwitches, loading])

  return (
    <SystemStatusContext.Provider value={{ killSwitches, loading }}>
      {children}
      <SystemMaintenanceModal
        isOpen={!!maintenanceApi}
        onClose={() => setMaintenanceApi(null)}
        apiName={maintenanceApi || '해당 시스템 API'}
        estimatedTime="어드민 비상 차단 점검 중 (복구 즉시 자동 재개)"
      />
    </SystemStatusContext.Provider>
  )
}

export const useSystemStatus = () => useContext(SystemStatusContext)
