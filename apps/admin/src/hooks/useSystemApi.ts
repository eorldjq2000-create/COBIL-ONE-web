'use client'

import { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useSystemMenus } from './system/useSystemMenus'
import { useGlobalApis } from './system/useGlobalApis'
import { useDashboardApis } from './system/useDashboardApis'
import { useIntegrations } from './system/useIntegrations'

export function useSystemApi() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [currentTab, setCurrentTab] = useState(searchParams.get('tab') || 'integrations')

  useEffect(() => {
    const tab = searchParams.get('tab')
    if (tab && tab !== currentTab) {
      setCurrentTab(tab)
    }
  }, [searchParams, currentTab])

  const handleTabChange = (tabId: string) => {
    setCurrentTab(tabId)
    router.replace(`/system-api?tab=${tabId}`, { scroll: false })
  }

  const menuState = useSystemMenus()
  const globalApisState = useGlobalApis()
  const dashboardApisState = useDashboardApis()
  const integrationsState = useIntegrations()

  return {
    currentTab,
    handleTabChange,
    ...menuState,
    ...globalApisState,
    ...dashboardApisState,
    integrations: integrationsState,
  }
}
