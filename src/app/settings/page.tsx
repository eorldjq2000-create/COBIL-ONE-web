"use client"

import React from 'react'
import { useMydbSettings } from "@/hooks/useMydbSettings"

import CompanyCodeSection from "@/components/settings/CompanyCodeSection"
import SubscriptionSection from "@/components/settings/SubscriptionSection"
import AiGovernanceAccordionSection from "@/components/settings/AiGovernanceAccordionSection"
import PwaInstallSection from "@/components/settings/PwaInstallSection"
import AlarmCenterSection from "@/components/settings/AlarmCenterSection"
import SecuritySettingsSection from "@/components/settings/SecuritySettingsSection"
import GestureSettingsSection from "@/components/settings/GestureSettingsSection"
import DangerZoneSection from "@/components/settings/DangerZoneSection"
import DemoModeSection from "@/components/settings/DemoModeSection"
import { useLanguage } from "@/contexts/LanguageContext";

export default function SettingsPage() {
  const { t } = useLanguage();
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
    isWithdrawModalOpen,
    setIsWithdrawModalOpen,
    withdrawPassword,
    setWithdrawPassword,
    isWithdrawing,
    executeWithdraw,
    isDemoMode,
    handleToggleDemoMode
  } = useMydbSettings()

  return (
    <div className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent">
          {t('설정')}</h1>
      </header>

      {/* 회사 식별 코드 섹션 */}
      <CompanyCodeSection
        appUser={appUser}
        copied={copied}
        handleCopyCode={handleCopyCode}
        router={router}
      />

      {/* 결제 및 구독 관리 섹션 */}
      <SubscriptionSection
        appUser={appUser}
        scheduledPlan={scheduledPlan}
        router={router}
      />

      {/* 사장님 지시: AI 가버넌스 & 프롬프트 보안 드롭다운 섹션 통합 */}
      <AiGovernanceAccordionSection />

      {/* PWA 바탕화면 앱 설치 섹션 */}
      <PwaInstallSection
        isInstallModalOpen={isInstallModalOpen}
        setIsInstallModalOpen={setIsInstallModalOpen}
        handleInstallClick={handleInstallClick}
      />

      {/* 데모 모드 설정 섹션 */}
      <DemoModeSection
        isDemoMode={isDemoMode}
        handleToggleDemoMode={handleToggleDemoMode}
      />

      {/* 알람 센터 설정 섹션 */}
      <AlarmCenterSection
        appUser={appUser}
        enableAbnormalQty={enableAbnormalQty}
        setEnableAbnormalQty={setEnableAbnormalQty}
        abnormalQtyThreshold={abnormalQtyThreshold}
        setAbnormalQtyThreshold={setAbnormalQtyThreshold}
        isSavingAlarms={isSavingAlarms}
        handleSaveAlarmSettings={handleSaveAlarmSettings}
      />

      {/* 비밀번호 및 이메일 변경 보안 섹션 */}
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
      />

      {/* 모바일 사이드바 제스처 감도 설정 섹션 */}
      <GestureSettingsSection
        swipeSensitivity={swipeSensitivity}
        handleSaveSwipeSensitivity={handleSaveSwipeSensitivity}
        enableScrollSnap={enableScrollSnap}
        handleToggleScrollSnap={handleToggleScrollSnap}
      />

      {/* 위험 구역 섹션 */}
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
  )
}
