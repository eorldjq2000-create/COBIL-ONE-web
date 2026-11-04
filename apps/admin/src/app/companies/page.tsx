"use client"

import React from 'react';
import { useCompanies } from "@/hooks/useCompanies"
import { useCompanyTokenActions } from "@/hooks/useCompanyTokenActions"
import CompanySearchAndFilters from "@/components/companies/CompanySearchAndFilters"
import CompaniesTable from "@/components/companies/CompaniesTable"
import SubscriptionAdjustModal from '@/components/SubscriptionAdjustModal'
import { toast } from 'sonner'
import { auth } from "@/lib/firebase"

export default function AdminCompanies() {
  const {
    allUsers,
    isLoading,
    expandedId,
    setExpandedId,
    isAdjustModalOpen,
    setIsAdjustModalOpen,
    adjustTarget,
    searchTerm,
    setSearchTerm,
    filterPremium,
    setFilterPremium,
    filterExpiring,
    setFilterExpiring,
    filterExpired,
    setFilterExpired,
    sortField,
    sortDirection,
    handleSort,
    sortedCompanies,
    handleOpenAdjustModal,
    handleEditCompanyName,
    handleExportCsv,
    formatDate
  } = useCompanies()

  const { handleGrantAiTokens } = useCompanyTokenActions()

  const [isExtendModalOpen, setIsExtendModalOpen] = React.useState(false)
  const [selectedUid, setSelectedUid] = React.useState<string | null>(null)
  const [isProcessing, setIsProcessing] = React.useState(false)

  const handleCancel = async (uid: string, company: string) => {
    if (!confirm(`[${company}] 업체의 정기결제를 해지(PENDING_CANCEL)하시겠습니까?\n이번 달 결제 주기까지만 이용 가능하며, 다음 결제가 차단됩니다.`)) return;
    
    setIsProcessing(true);
    toast.loading("해지 처리 중...", { id: "cancel-loading" });
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/subscriptions/cancel', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ uid })
      });
      const data = await res.json();
      
      if (!res.ok) throw new Error(data.error);
      
      toast.success(`${company} 업체의 정기결제가 해지되었습니다.`, { id: "cancel-loading" });
    } catch (error: any) {
      toast.error(`오류 발생: ${error.message}`, { id: "cancel-loading" });
    } finally {
      setIsProcessing(false);
    }
  }

  const openExtendModal = (uid: string) => {
    setSelectedUid(uid);
    setIsExtendModalOpen(true);
  }

  const handleExtend = async (days: number) => {
    if (!selectedUid) return;
    
    setIsProcessing(true);
    toast.loading(`${days}일 기한 연장 처리 중...`, { id: "extend-loading" });
    
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/subscriptions/extend', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ uid: selectedUid, daysToAdd: days })
      });
      const data = await res.json();
      
      if (!res.ok) throw new Error(data.error);
      
      toast.success(`이용 기한이 ${days}일 연장되었습니다.`, { id: "extend-loading" });
      setIsExtendModalOpen(false);
    } catch (error: any) {
      toast.error(`오류 발생: ${error.message}`, { id: "extend-loading" });
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">기업 관리</h1>

      {/* 검색 및 필터 패널 */}
      <CompanySearchAndFilters
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        filterPremium={filterPremium}
        setFilterPremium={setFilterPremium}
        filterExpiring={filterExpiring}
        setFilterExpiring={setFilterExpiring}
        filterExpired={filterExpired}
        setFilterExpired={setFilterExpired}
        handleExportCsv={handleExportCsv}
      />

      {/* 기업 목록 테이블 */}
      <CompaniesTable
        sortedCompanies={sortedCompanies}
        allUsers={allUsers}
        isLoading={isLoading}
        expandedId={expandedId}
        setExpandedId={setExpandedId}
        sortField={sortField}
        sortDirection={sortDirection}
        handleSort={handleSort}
        handleOpenAdjustModal={handleOpenAdjustModal}
        handleEditCompanyName={handleEditCompanyName}
        handleGrantAiTokens={handleGrantAiTokens}
        formatDate={formatDate}
        handleCancel={handleCancel}
        openExtendModal={openExtendModal}
        isProcessing={isProcessing}
      />

      {/* 임의 요금제/인원 한도 수동 조정을 위한 관리자 어드민 팝업 */}
      {isAdjustModalOpen && adjustTarget && (
        <SubscriptionAdjustModal
          isOpen={isAdjustModalOpen}
          onClose={() => setIsAdjustModalOpen(false)}
          targetData={adjustTarget}
          targetType="company"
        />
      )}

      {/* 기한 연장 모달 */}
      {isExtendModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-sm p-6 shadow-xl border border-neutral-200 dark:border-neutral-800 animate-in fade-in zoom-in-95 duration-200">
            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-2">이용 기한 연장</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">해당 고객에게 추가 서비스 일수를 부여합니다. 만료일이 자동으로 연장됩니다.</p>
            
            <div className="grid grid-cols-3 gap-3 mb-6">
              <button onClick={() => handleExtend(7)} disabled={isProcessing} className="py-3 border border-blue-200 dark:border-blue-900 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/20 dark:hover:bg-blue-900/40 text-blue-700 dark:text-blue-400 rounded-xl font-bold transition-colors disabled:opacity-50">
                +7일
              </button>
              <button onClick={() => handleExtend(15)} disabled={isProcessing} className="py-3 border border-indigo-200 dark:border-indigo-900 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/20 dark:hover:bg-indigo-900/40 text-indigo-700 dark:text-indigo-400 rounded-xl font-bold transition-colors disabled:opacity-50">
                +15일
              </button>
              <button onClick={() => handleExtend(30)} disabled={isProcessing} className="py-3 border border-purple-200 dark:border-purple-900 bg-purple-50 hover:bg-purple-100 dark:bg-purple-900/20 dark:hover:bg-purple-900/40 text-purple-700 dark:text-purple-400 rounded-xl font-bold transition-colors disabled:opacity-50">
                +30일
              </button>
            </div>
            
            <button 
              onClick={() => setIsExtendModalOpen(false)}
              disabled={isProcessing}
              className="w-full py-2.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-medium rounded-xl transition-colors disabled:opacity-50"
            >
              취소
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
