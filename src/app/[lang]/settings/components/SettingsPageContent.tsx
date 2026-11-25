"use client";

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';
import { useMydbSettings } from "@/hooks/useMydbSettings";

import AiGovernanceAccordionSection from "@/components/settings/AiGovernanceAccordionSection";
import AiTokenLotsSection from "@/components/settings/AiTokenLotsSection";
import AiCoinHistorySection from "@/components/settings/AiCoinHistorySection";
import LocalAiSettingsCard from "@/components/local/LocalAiSettingsCard";
import { isLocalInstallMode } from "@/lib/local/localMode";
import DashboardSettings from "@/components/settings/DashboardSettings";
import { useLanguage } from "@/contexts/LanguageContext";
import { SettingsTabNav } from "@/components/settings/tabs/SettingsTabNav";
import { WorkspaceTabContent } from "@/components/settings/tabs/WorkspaceTabContent";
import { SecurityTabContent } from "@/components/settings/tabs/SecurityTabContent";
import { DeviceTabContent } from "@/components/settings/tabs/DeviceTabContent";
import { DangerTabContent } from "@/components/settings/tabs/DangerTabContent";

function SettingsInnerContent() {
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const nextRouter = useLocalizedRouter();
  
  const currentTab = searchParams.get('tab') || 'workspace';

  const handleTabChange = (tabId: string) => {
    nextRouter.push(`/settings?tab=${tabId}`);
  };

  const s = useMydbSettings();
  const localMode = isLocalInstallMode();

  const TABS = [
    { id: "workspace", label: t("내 워크스페이스") },
    { id: "ai", label: localMode ? "로컬 AI (오프라인)" : t("AI 가버넌스") },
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
        <SettingsTabNav
          tabs={TABS}
          currentTab={currentTab}
          onTabChange={handleTabChange}
        />

        <div className="flex-1 space-y-8 max-w-4xl">
          {currentTab === 'workspace' && (
            <WorkspaceTabContent
              appUser={s.appUser}
              copied={s.copied}
              handleCopyCode={s.handleCopyCode}
              scheduledPlan={s.scheduledPlan}
              router={s.router}
            />
          )}

          {currentTab === 'ai' && (
            localMode ? (
              <div className="space-y-8 animate-in fade-in duration-300">
                <LocalAiSettingsCard />
              </div>
            ) : (
              <div className="space-y-8 animate-in fade-in duration-300">
                <AiGovernanceAccordionSection />
                <AiTokenLotsSection />
                <AiCoinHistorySection appUser={s.appUser} />
              </div>
            )
          )}

          {currentTab === 'security' && (
            <SecurityTabContent
              appUser={s.appUser}
              enableAbnormalQty={s.enableAbnormalQty}
              setEnableAbnormalQty={s.setEnableAbnormalQty}
              abnormalQtyThreshold={s.abnormalQtyThreshold}
              setAbnormalQtyThreshold={s.setAbnormalQtyThreshold}
              isSavingAlarms={s.isSavingAlarms}
              handleSaveAlarmSettings={s.handleSaveAlarmSettings}
              currentPassword={s.currentPassword}
              setCurrentPassword={s.setCurrentPassword}
              newPassword={s.newPassword}
              setNewPassword={s.setNewPassword}
              confirmPassword={s.confirmPassword}
              setConfirmPassword={s.setConfirmPassword}
              isChangingPassword={s.isChangingPassword}
              handleChangePassword={s.handleChangePassword}
              newEmail={s.newEmail}
              setNewEmail={s.setNewEmail}
              isChangingEmail={s.isChangingEmail}
              handleChangeEmail={s.handleChangeEmail}
              pinCurrent={s.pinCurrent}
              setPinCurrent={s.setPinCurrent}
              pinNew={s.pinNew}
              setPinNew={s.setPinNew}
              pinConfirm={s.pinConfirm}
              setPinConfirm={s.setPinConfirm}
              isChangingPin={s.isChangingPin}
              handleChangePin={s.handleChangePin}
            />
          )}

          {currentTab === 'device' && (
            <DeviceTabContent
              isInstallModalOpen={s.isInstallModalOpen}
              setIsInstallModalOpen={s.setIsInstallModalOpen}
              handleInstallClick={s.handleInstallClick}
              swipeSensitivity={s.swipeSensitivity}
              handleSaveSwipeSensitivity={s.handleSaveSwipeSensitivity}
              enableScrollSnap={s.enableScrollSnap}
              handleToggleScrollSnap={s.handleToggleScrollSnap}
            />
          )}

          {currentTab === 'dashboard' && (
            <div className="space-y-8 animate-in fade-in duration-300">
              <DashboardSettings />
            </div>
          )}

          {currentTab === 'danger' && (
            <DangerTabContent
              appUser={s.appUser}
              isDeleting={s.isDeleting}
              isDeleteModalOpen={s.isDeleteModalOpen}
              setIsDeleteModalOpen={s.setIsDeleteModalOpen}
              deleteConfirmText={s.deleteConfirmText}
              setDeleteConfirmText={s.setDeleteConfirmText}
              handleDeleteClick={s.handleDeleteClick}
              executeDeleteCompany={s.executeDeleteCompany}
              isWithdrawModalOpen={s.isWithdrawModalOpen}
              setIsWithdrawModalOpen={s.setIsWithdrawModalOpen}
              withdrawPassword={s.withdrawPassword}
              setWithdrawPassword={s.setWithdrawPassword}
              isWithdrawing={s.isWithdrawing}
              executeWithdraw={s.executeWithdraw}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export default function SettingsPageContent() {
  return (
    <Suspense fallback={
      <div className="w-full flex items-center justify-center p-20 text-neutral-500">
        <div className="animate-pulse">Loading settings...</div>
      </div>
    }>
      <SettingsInnerContent />
    </Suspense>
  );
}
