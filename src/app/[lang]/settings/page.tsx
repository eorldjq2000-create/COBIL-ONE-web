"use client"

import React, { Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { useMydbSettings } from "@/hooks/useMydbSettings"

import { ShieldCheck } from 'lucide-react'
import CompanyCodeSection from "@/components/settings/CompanyCodeSection"
import SubscriptionSection from "@/components/settings/SubscriptionSection"
import AiGovernanceAccordionSection from "@/components/settings/AiGovernanceAccordionSection"
import PwaInstallSection from "@/components/settings/PwaInstallSection"
import AlarmCenterSection from "@/components/settings/AlarmCenterSection"
import SecuritySettingsSection from "@/components/settings/SecuritySettingsSection"
import GestureSettingsSection from "@/components/settings/GestureSettingsSection"
import ThemeSettingsSection from "@/components/settings/ThemeSettingsSection"
import AiCoinHistorySection from "@/components/settings/AiCoinHistorySection"
import DangerZoneSection from "@/components/settings/DangerZoneSection"
import MarketingConsentCenter from "@/components/settings/MarketingConsentCenter"
import DashboardSettings from "@/components/settings/DashboardSettings"
import { useLanguage } from "@/contexts/LanguageContext";

function SettingsContent() {
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const nextRouter = useRouter();
  
  const currentTab = searchParams.get('tab') || 'workspace';

  const handleTabChange = (tabId: string) => {
    nextRouter.push(`/settings?tab=${tabId}`);
  };

  const {
    theme,
    setTheme,
    appUser,
    router,
    copied,
    isDeleting,
    isDeleteModalOpen,
    setIsDeleteModalOpen,
    deleteConfirmText,
    setDeleteConfirmText,
    enableAbnormalQty,
    setEnableAbnormalQty,
    abnormalQtyThreshold,
    setAbnormalQtyThreshold,
    isSavingAlarms,
    scheduledPlan,
    isInstallModalOpen,
    setIsInstallModalOpen,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    isChangingPassword,
    swipeSensitivity,
    handleSaveSwipeSensitivity,
    enableScrollSnap,
    handleToggleScrollSnap,
    handleInstallClick,
    handleSaveAlarmSettings,
    handleCopyCode,
    handleDeleteClick,
    executeDeleteCompany,
    handleChangePassword,
    newEmail,
    setNewEmail,
    isChangingEmail,
    handleChangeEmail,
    pinCurrent,
    setPinCurrent,
    pinNew,
    setPinNew,
    pinConfirm,
    setPinConfirm,
    isChangingPin,
    handleChangePin,
    isWithdrawModalOpen,
    setIsWithdrawModalOpen,
    withdrawPassword,
    setWithdrawPassword,
    isWithdrawing,
    executeWithdraw
  } = useMydbSettings()

  const TABS = [
    { id: "workspace", label: t("내 워크스페이스") },
    { id: "ai", label: t("AI 가버넌스") },
    { id: "security", label: t("알림 및 보안") },
    { id: "device", label: t("기기 설정") },
    { id: "dashboard", label: t("대시보드 설정") },
    { id: "danger", label: t("위험 구역") },
  ];

  return (
    <div className="w-full max-w-[95%] mx-auto p-4 md:p-8 pb-20">
      <header className="mb-6 md:mb-8">
        <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent">
          {t('설정')}
        </h1>
      </header>

      <div className="flex flex-col md:flex-row gap-8">
        {/* LNB Sidebar / Top Tab Bar for Mobile */}
        <div className="md:w-64 flex-shrink-0">
          <div className="flex overflow-x-auto whitespace-nowrap md:flex-col gap-2 pb-2 md:pb-0 scrollbar-hide">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => handleTabChange(tab.id)}
                className={`text-left px-4 py-3 rounded-xl transition-all duration-200 font-medium ${
                  currentTab === tab.id
                    ? "bg-blue-50 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400"
                    : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 space-y-8 max-w-4xl">
          {currentTab === 'workspace' && (
            <div className="space-y-8 animate-in fade-in duration-300">
              <CompanyCodeSection
                appUser={appUser}
                copied={copied}
                handleCopyCode={handleCopyCode}
                router={router}
              />
              <SubscriptionSection
                appUser={appUser}
                scheduledPlan={scheduledPlan}
                router={router}
              />
            </div>
          )}


          {currentTab === 'ai' && (
            <div className="space-y-8 animate-in fade-in duration-300">
              <AiGovernanceAccordionSection />
              <AiCoinHistorySection appUser={appUser} />
            </div>
          )}

          {currentTab === 'security' && (
            <div className="space-y-8 animate-in fade-in duration-300">
              
              {/* WORM 감사 로그 진입 카드 */}
              <div className="p-6 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-neutral-900 dark:text-white text-base flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-indigo-500" />
                    {t('WORM 감사 로그 (무결성 보장)')}
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                    {t('SHA-256 체인 해시 기반 영구 삭제/위변조 방지 컴플라이언스 감사 이력을 조회합니다.')}
                  </p>
                </div>
                <button
                  onClick={() => nextRouter.push('/settings/compliance/worm')}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow transition whitespace-nowrap"
                >
                  {t('감사 로그 조회')}
                </button>
              </div>

              <AlarmCenterSection
                appUser={appUser}
                enableAbnormalQty={enableAbnormalQty}
                setEnableAbnormalQty={setEnableAbnormalQty}
                abnormalQtyThreshold={abnormalQtyThreshold}
                setAbnormalQtyThreshold={setAbnormalQtyThreshold}
                isSavingAlarms={isSavingAlarms}
                handleSaveAlarmSettings={handleSaveAlarmSettings}
              />
              <SecuritySettingsSection
                currentPassword={currentPassword}
                setCurrentPassword={setCurrentPassword}
                newPassword={newPassword}
                setNewPassword={setNewPassword}
                confirmPassword={confirmPassword}
                setConfirmPassword={setConfirmPassword}
                isChangingPassword={isChangingPassword}
                handleChangePassword={handleChangePassword}
                newEmail={newEmail}
                setNewEmail={setNewEmail}
                isChangingEmail={isChangingEmail}
                handleChangeEmail={handleChangeEmail}
                pinCurrent={pinCurrent}
                setPinCurrent={setPinCurrent}
                pinNew={pinNew}
                setPinNew={setPinNew}
                pinConfirm={pinConfirm}
                setPinConfirm={setPinConfirm}
                isChangingPin={isChangingPin}
                handleChangePin={handleChangePin}
                hasPinSet={!!appUser?.hasPinSet}
              />
            </div>
          )}

          {currentTab === 'device' && (
            <div className="space-y-8 animate-in fade-in duration-300">
              <PwaInstallSection
                isInstallModalOpen={isInstallModalOpen}
                setIsInstallModalOpen={setIsInstallModalOpen}
                handleInstallClick={handleInstallClick}
              />
              <div className="block md:hidden">
                <GestureSettingsSection
                  swipeSensitivity={swipeSensitivity}
                  handleSaveSwipeSensitivity={handleSaveSwipeSensitivity}
                  enableScrollSnap={enableScrollSnap}
                  handleToggleScrollSnap={handleToggleScrollSnap}
                />
              </div>
            </div>
          )}

          {currentTab === 'dashboard' && (
            <div className="space-y-8 animate-in fade-in duration-300">
              <DashboardSettings />
            </div>
          )}

          {currentTab === 'danger' && (
            <div className="space-y-8 animate-in fade-in duration-300">
              <DangerZoneSection
                appUser={appUser}
                isDeleting={isDeleting}
                isDeleteModalOpen={isDeleteModalOpen}
                setIsDeleteModalOpen={setIsDeleteModalOpen}
                deleteConfirmText={deleteConfirmText}
                setDeleteConfirmText={setDeleteConfirmText}
                handleDeleteClick={handleDeleteClick}
                executeDeleteCompany={executeDeleteCompany}
                isWithdrawModalOpen={isWithdrawModalOpen}
                setIsWithdrawModalOpen={setIsWithdrawModalOpen}
                withdrawPassword={withdrawPassword}
                setWithdrawPassword={setWithdrawPassword}
                isWithdrawing={isWithdrawing}
                executeWithdraw={executeWithdraw}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function SettingsPage() {
  return (
    <Suspense fallback={
      <div className="w-full flex items-center justify-center p-20 text-neutral-500">
        <div className="animate-pulse">Loading settings...</div>
      </div>
    }>
      <SettingsContent />
    </Suspense>
  )
}
