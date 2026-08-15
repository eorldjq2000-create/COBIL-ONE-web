import React from 'react'
import DangerZoneSection from "@/components/settings/DangerZoneSection"

interface DangerTabContentProps {
  appUser: any
  isDeleting: boolean
  isDeleteModalOpen: boolean
  setIsDeleteModalOpen: (val: boolean) => void
  deleteConfirmText: string
  setDeleteConfirmText: (val: string) => void
  handleDeleteClick: () => void
  executeDeleteCompany: () => void
  isWithdrawModalOpen: boolean
  setIsWithdrawModalOpen: (val: boolean) => void
  withdrawPassword: string
  setWithdrawPassword: (val: string) => void
  isWithdrawing: boolean
  executeWithdraw: () => void
}

export function DangerTabContent({
  appUser,
  isDeleting,
  isDeleteModalOpen,
  setIsDeleteModalOpen,
  deleteConfirmText,
  setDeleteConfirmText,
  handleDeleteClick,
  executeDeleteCompany,
  isWithdrawModalOpen,
  setIsWithdrawModalOpen,
  withdrawPassword,
  setWithdrawPassword,
  isWithdrawing,
  executeWithdraw
}: DangerTabContentProps) {
  return (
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
  )
}
