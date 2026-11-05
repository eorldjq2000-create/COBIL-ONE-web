"use client"

import { useAuth } from "@/contexts/AuthContext"
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter"
import { useAlarmSettings } from "./settings/useAlarmSettings"
import { useAccountSecurity } from "./settings/useAccountSecurity"
import { useCompanyManagement } from "./settings/useCompanyManagement"
import { useAppPreferences } from "./settings/useAppPreferences"

/**
 * @deprecated 이 훅은 하위 호환성을 위해 유지되는 파사드(Facade) 훅입니다.
 * 단일 책임 원칙(SRP) 위배로 인해 리렌더링 범위가 넓어질 수 있으므로,
 * 신규 컴포넌트나 리팩토링 시 개별 훅(useAlarmSettings, useAccountSecurity, useCompanyManagement, useAppPreferences)을 직접 import하여 사용해 주십시오.
 */
export function useMydbSettings() {
  const { appUser } = useAuth()
  const router = useLocalizedRouter()

  const alarmSettings = useAlarmSettings()
  const accountSecurity = useAccountSecurity()
  const companyManagement = useCompanyManagement()
  const appPreferences = useAppPreferences()

  return {
    appUser,
    router,
    ...alarmSettings,
    ...accountSecurity,
    ...companyManagement,
    ...appPreferences
  }
}
