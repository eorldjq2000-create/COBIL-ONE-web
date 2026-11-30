import React from 'react'
import CompanyCodeSection from "@/components/settings/CompanyCodeSection"
import CompanyProfileSection from "@/components/settings/CompanyProfileSection"
import SubscriptionSection from "@/components/settings/SubscriptionSection"
import DataExportCard from "@/components/settings/tabs/DataExportCard"
import BranchIsolationSection from "@/components/settings/BranchIsolationSection"
import ProcurementPolicySection from "@/components/settings/ProcurementPolicySection"
import CapacityPolicySection from "@/components/settings/CapacityPolicySection"
import IntegrationCenterCard from "@/components/settings/tabs/IntegrationCenterCard"
import UsageMonthlyCard from "@/components/settings/usage/UsageMonthlyCard"
import ApiKeysPanel from "@/components/settings/integrations/ApiKeysPanel"
import WebhooksPanel from "@/components/settings/integrations/WebhooksPanel"
import { useLanguage } from "@/contexts/LanguageContext"
import { getRouteLocale } from "@/utils/locale"
import { apiFetch } from "@/lib/apiClient"
import { isLocalInstallMode } from "@/lib/local/localMode"

interface WorkspaceTabContentProps {
  appUser: any
  copied: boolean
  handleCopyCode: () => void
  scheduledPlan: any
  router: any
}

export function WorkspaceTabContent({
  appUser,
  copied,
  handleCopyCode,
  scheduledPlan,
  router
}: WorkspaceTabContentProps) {
  const { lang, t } = useLanguage()
  const localMode = isLocalInstallMode()
  const isMasterOrAdmin = appUser?.role === 'master' || appUser?.role === 'admin'
  const routeLocale = getRouteLocale(lang)

  const handleReopenOnboarding = async () => {
    try {
      await apiFetch('/api/companies/onboarding', {
        method: 'POST',
        body: JSON.stringify({ action: 'REOPEN' }),
      })
      router.push(`/${routeLocale}/dashboard`)
    } catch (err) {
      console.error('[WorkspaceTabContent] Failed to reopen onboarding:', err)
    }
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      <CompanyCodeSection
        appUser={appUser}
        copied={copied}
        handleCopyCode={handleCopyCode}
        router={router}
      />
      <CompanyProfileSection appUser={appUser} />
      {!localMode && <IntegrationCenterCard />}
      {!localMode && <UsageMonthlyCard />}
      {!localMode && <ApiKeysPanel />}
      {!localMode && <WebhooksPanel />}
      <DataExportCard />
      {appUser?.role === 'master' && <BranchIsolationSection />}
      {isMasterOrAdmin && <ProcurementPolicySection />}
      {isMasterOrAdmin && <CapacityPolicySection />}
      {isMasterOrAdmin && !localMode && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-800">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{t('EDI 거래처')}</h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{t('거래처가 요구하는 발주·납품 통지 연동')}</p>
          </div>
          <button type="button" onClick={() => router.push(`/${lang}/settings/edi`)} className="px-3.5 py-2 min-h-[44px] text-xs font-medium rounded-lg border transition shrink-0 text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 border-indigo-200 dark:border-indigo-800/80 hover:bg-indigo-50 dark:hover:bg-indigo-950/30">{t('설정')}</button>
        </div>
      )}
      {isMasterOrAdmin && !localMode && (
        <div className={[
          'flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4',
          'rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-800',
        ].join(' ')}>
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {t('첫 설정 가이드')}
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {t('카드를 닫았거나 새 모듈을 구독했다면 다시 열 수 있어요.')}
            </p>
          </div>
          <button
            type="button"
            onClick={handleReopenOnboarding}
            className={[
              'px-3.5 py-2 min-h-[44px] text-xs font-medium rounded-lg border transition shrink-0',
              'text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300',
              'border-indigo-200 dark:border-indigo-800/80 hover:bg-indigo-50 dark:hover:bg-indigo-950/30',
            ].join(' ')}
          >
            {t('다시 보기')}
          </button>
        </div>
      )}
      <SubscriptionSection
        appUser={appUser}
        scheduledPlan={scheduledPlan}
        router={router}
      />
    </div>
  )
}
