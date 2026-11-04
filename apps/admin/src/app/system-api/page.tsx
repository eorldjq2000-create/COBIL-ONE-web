'use client'

import React from 'react'
import { Sliders, Activity, Menu, Globe, LayoutDashboard } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useSystemApi } from '@/hooks/useSystemApi'
import IntegrationCenterSection from '@/components/system/IntegrationCenterSection'
import SystemMenusSection from '@/components/system/SystemMenusSection'
import GlobalApisSection from '@/components/system/GlobalApisSection'
import AdminApiKeysSection from '@/components/settings/AdminApiKeysSection'

const TABS = [
  { id: 'integrations', label: '연동 통합 관제 (F0·F3)', icon: Activity },
  { id: 'menus', label: '시스템 메뉴 제어', icon: Menu },
  { id: 'global_apis', label: '글로벌 공용 API', icon: Globe },
  { id: 'dashboard_apis', label: '대시보드 API 관리', icon: LayoutDashboard },
]

export default function SystemApiPage() {
  const { appUser, loading } = useAuth()
  const apiState = useSystemApi()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center text-neutral-500 p-8 text-xs">인증 정보를 확인하는 중입니다...</div>
      </div>
    )
  }

  if (!appUser || appUser.role !== 'admin' || appUser.permission_level !== 99) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center text-red-500 p-8 text-xs font-bold">접근 권한이 없습니다. 최고관리자만 접근 가능합니다.</div>
      </div>
    )
  }

  const {
    currentTab, handleTabChange,
    geminiKeys, setGeminiKeys,
    weatherKey, setWeatherKey,
    storedGeminiKeyCount, storedWeatherKeySaved,
    clearGeminiKeys, isSavingDashboardApis, handleSaveDashboardApis,
    isFetchingDashboardApis,
    integrations,
  } = apiState

  return (
    <main className="p-6 space-y-6 max-w-7xl mx-auto font-sans relative">
      <div className="absolute inset-0 -z-10 bg-gradient-to-br from-blue-50/50 via-white to-purple-50/50 dark:from-neutral-900 dark:via-neutral-950 dark:to-neutral-900 rounded-3xl blur-3xl opacity-50"></div>

      <div className="flex items-center gap-3 relative z-10">
        <div className="p-2.5 bg-white/60 dark:bg-neutral-800/60 backdrop-blur-xl border border-white/40 dark:border-neutral-700/50 text-blue-600 dark:text-blue-400 rounded-2xl shadow-xs">
          <Sliders className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white tracking-tight">시스템 & 연동 통합 관제 센터</h1>
          <p className="text-xs text-neutral-500 mt-0.5">외부 API 연동 상태 점검판, 키 레지스트리, 비상 스위치 및 ERP 모듈을 일괄 관리합니다.</p>
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-8 mt-6">
        <aside className="w-full md:w-64 shrink-0">
          <div className="bg-white/60 dark:bg-neutral-800/60 backdrop-blur-xl border border-white/40 dark:border-neutral-700/50 rounded-3xl p-3 shadow-lg shadow-blue-900/5 dark:shadow-black/20 sticky top-24">
            <nav className="flex flex-col gap-1.5">
              {TABS.map((tab) => {
                const isActive = currentTab === tab.id
                const Icon = tab.icon
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleTabChange(tab.id)}
                    className={`w-full text-left px-4 py-3 rounded-2xl transition-all duration-300 flex items-center gap-2.5 ${
                      isActive
                        ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-bold shadow-md'
                        : 'text-neutral-600 dark:text-neutral-400 hover:bg-white/80 dark:hover:bg-neutral-700/50 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-sm tracking-tight">{tab.label}</span>
                  </button>
                )
              })}
            </nav>
          </div>
        </aside>

        <div className="flex-1 min-w-0 pb-20">
          {currentTab === 'integrations' && (
            <IntegrationCenterSection integrations={integrations} />
          )}

          {currentTab === 'menus' && (
            <SystemMenusSection menuState={apiState} />
          )}

          {currentTab === 'global_apis' && (
            <GlobalApisSection />
          )}

          {currentTab === 'dashboard_apis' && !isFetchingDashboardApis && (
            <div className="animate-in fade-in duration-300">
              <AdminApiKeysSection
                geminiKeys={geminiKeys}
                setGeminiKeys={setGeminiKeys}
                weatherKey={weatherKey}
                setWeatherKey={setWeatherKey}
                isSavingApiKeys={isSavingDashboardApis}
                handleSaveApiKeys={handleSaveDashboardApis}
                storedGeminiKeyCount={storedGeminiKeyCount}
                storedWeatherKeySaved={storedWeatherKeySaved}
                clearGeminiKeys={clearGeminiKeys}
              />
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
