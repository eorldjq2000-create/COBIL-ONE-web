"use client"

import React, { Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { useCobilSettings } from "@/hooks/useCobilSettings"

import CobilCompanyCodeSection from "@/components/settings/CobilCompanyCodeSection"
import AdminPricingSection from "@/components/settings/AdminPricingSection"
import AdminSeatPricingSection from "@/components/settings/AdminSeatPricingSection"
import CobilThemeSection from "@/components/settings/CobilThemeSection"
import CobilPwaInstallSection from "@/components/settings/CobilPwaInstallSection"
import CobilAlarmCenterSection from "@/components/settings/CobilAlarmCenterSection"
import CobilSecuritySection from "@/components/settings/CobilSecuritySection"
import CobilDangerZoneSection from "@/components/settings/CobilDangerZoneSection"
import BillingPolicySection from "@/components/settings/BillingPolicySection"

function SettingsContent() {
  const searchParams = useSearchParams()
  const nextRouter = useRouter()
  
  const currentTab = searchParams.get('tab') || 'pricing'

  const handleTabChange = (tabId: string) => {
    nextRouter.push(`/settings?tab=${tabId}`)
  }

  const {
    theme, setTheme, appUser, router, copied, isDeleting,
    isDeleteModalOpen, setIsDeleteModalOpen, deleteConfirmText, setDeleteConfirmText,
    enableAbnormalQty, setEnableAbnormalQty, abnormalQtyThreshold, setAbnormalQtyThreshold,
    priceCore, setPriceCore, discountCore, setDiscountCore,
    priceScm, setPriceScm, discountScm, setDiscountScm,
    priceFinance, setPriceFinance, discountFinance, setDiscountFinance,
    priceSales, setPriceSales, discountSales, setDiscountSales,
    priceProduction, setPriceProduction, discountProduction, setDiscountProduction,
    priceHr, setPriceHr, discountHr, setDiscountHr,
    priceApproval, setPriceApproval, discountApproval, setDiscountApproval,
    pricePerToken, setPricePerToken, discountToken1k, setDiscountToken1k, discountToken3k, setDiscountToken3k, discountToken5k, setDiscountToken5k,
    globalDiscount, setGlobalDiscount, isSavingPricing, applyGlobalDiscount, handleSavePricing,
    isInstallModalOpen, setIsInstallModalOpen, isPasswordModalOpen, setIsPasswordModalOpen,
    currentPassword, setCurrentPassword, newPassword, setNewPassword, confirmPassword, setConfirmPassword,
    isUpdatingPassword, handleInstallClick, isSavingAlarms, handleSaveAlarmSettings, handleCopyCode,
    handleDeleteClick, executeDeleteCompany, handleOpenPasswordModal, handleUpdatePassword
  } = useCobilSettings()

  const TABS = [
    { id: "pricing", label: "서비스 요금 설정" },
    { id: "security", label: "보안 및 접근 통제" },
  ]

  return (
    <div className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent">
          설정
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
                className={`px-4 py-3 md:py-3 md:px-5 rounded-xl text-sm font-bold transition-all flex items-center justify-between group ${
                  currentTab === tab.id
                    ? "bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 shadow-md"
                    : "bg-white dark:bg-neutral-900 text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tab Content */}
        <div className="flex-1 max-w-4xl min-w-0">
          {currentTab === 'pricing' && (
            <div className="space-y-8 animate-in fade-in duration-300">
              <CobilCompanyCodeSection
                appUser={appUser}
                copied={copied}
                handleCopyCode={handleCopyCode}
                router={router}
              />
              <AdminPricingSection
                appUser={appUser}
                priceCore={priceCore}
                setPriceCore={setPriceCore}
                discountCore={discountCore}
                setDiscountCore={setDiscountCore}
                priceScm={priceScm}
                setPriceScm={setPriceScm}
                discountScm={discountScm}
                setDiscountScm={setDiscountScm}
                priceFinance={priceFinance}
                setPriceFinance={setPriceFinance}
                discountFinance={discountFinance}
                setDiscountFinance={setDiscountFinance}
                priceSales={priceSales}
                setPriceSales={setPriceSales}
                discountSales={discountSales}
                setDiscountSales={setDiscountSales}
                priceProduction={priceProduction}
                setPriceProduction={setPriceProduction}
                discountProduction={discountProduction}
                setDiscountProduction={setDiscountProduction}
                priceHr={priceHr}
                setPriceHr={setPriceHr}
                discountHr={discountHr}
                setDiscountHr={setDiscountHr}
                priceApproval={priceApproval}
                setPriceApproval={setPriceApproval}
                discountApproval={discountApproval}
                setDiscountApproval={setDiscountApproval}
                pricePerToken={pricePerToken}
                setPricePerToken={setPricePerToken}
                discountToken1k={discountToken1k}
                setDiscountToken1k={setDiscountToken1k}
                discountToken3k={discountToken3k}
                setDiscountToken3k={setDiscountToken3k}
                discountToken5k={discountToken5k}
                setDiscountToken5k={setDiscountToken5k}
                globalDiscount={globalDiscount}
                setGlobalDiscount={setGlobalDiscount}
                isSavingPricing={isSavingPricing}
                applyGlobalDiscount={applyGlobalDiscount}
                handleSavePricing={handleSavePricing}
              />
              <AdminSeatPricingSection />
              <BillingPolicySection appUser={appUser} />
            </div>
          )}



          {currentTab === 'security' && (
            <div className="space-y-8 animate-in fade-in duration-300">
              <CobilThemeSection theme={theme} setTheme={setTheme} />
              <CobilPwaInstallSection
                isInstallModalOpen={isInstallModalOpen}
                setIsInstallModalOpen={setIsInstallModalOpen}
                handleInstallClick={handleInstallClick}
              />
              <CobilAlarmCenterSection
                appUser={appUser}
                enableAbnormalQty={enableAbnormalQty}
                setEnableAbnormalQty={setEnableAbnormalQty}
                abnormalQtyThreshold={abnormalQtyThreshold}
                setAbnormalQtyThreshold={setAbnormalQtyThreshold}
                isSavingAlarms={isSavingAlarms}
                handleSaveAlarmSettings={handleSaveAlarmSettings}
              />
              <CobilSecuritySection
                isPasswordModalOpen={isPasswordModalOpen}
                setIsPasswordModalOpen={setIsPasswordModalOpen}
                currentPassword={currentPassword}
                setCurrentPassword={setCurrentPassword}
                newPassword={newPassword}
                setNewPassword={setNewPassword}
                confirmPassword={confirmPassword}
                setConfirmPassword={setConfirmPassword}
                isUpdatingPassword={isUpdatingPassword}
                handleOpenPasswordModal={handleOpenPasswordModal}
                handleUpdatePassword={handleUpdatePassword}
              />
              <CobilDangerZoneSection
                appUser={appUser}
                isDeleting={isDeleting}
                isDeleteModalOpen={isDeleteModalOpen}
                setIsDeleteModalOpen={setIsDeleteModalOpen}
                deleteConfirmText={deleteConfirmText}
                setDeleteConfirmText={setDeleteConfirmText}
                handleDeleteClick={handleDeleteClick}
                executeDeleteCompany={executeDeleteCompany}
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
