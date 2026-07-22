"use client"

import React from 'react'
import { FolderTree } from "lucide-react"
import { useBranchTransfer } from "@/hooks/useBranchTransfer"

import TransferRequestForm from "@/components/inventory/TransferRequestForm"
import TransferHistoryTable from "@/components/inventory/TransferHistoryTable"
import { useLanguage } from "@/contexts/LanguageContext";

export default function BranchTransferContent() {
    const { t } = useLanguage();
  const {
    branches,
    fromBranch,
    setFromBranch,
    toBranch,
    setToBranch,
    searchTerm,
    setSearchTerm,
    products,
    selectedProduct,
    setSelectedProduct,
    transferAmount,
    setTransferAmount,
    isSubmitting,
    logs,
    logSearch,
    setLogSearch,
    logMonth,
    setLogMonth,
    logSortCol,
    setLogSortCol,
    logSortDir,
    setLogSortDir,
    handleSearch,
    executeTransfer
  } = useBranchTransfer()

  return (
    <main className="w-full h-full overflow-y-auto custom-scrollbar p-6 md:p-8 animate-in fade-in duration-500">
      <div className="max-w-5xl mx-auto space-y-6 min-h-full">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-neutral-900 dark:text-white flex items-center gap-3">
          <FolderTree className="w-8 h-8 text-blue-500" />
          {t('창고 재고이동')}</h1>
        <p className="text-neutral-500 dark:text-neutral-400 mt-2">
          {t('지점(창고) 간 재고를 안전하고 정확하게 이동시킵니다.')}</p>
      </div>

      {/* 재고 이동 요청 등록 양식 */}
      <TransferRequestForm
        branches={branches}
        fromBranch={fromBranch}
        setFromBranch={setFromBranch}
        toBranch={toBranch}
        setToBranch={setToBranch}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        products={products}
        selectedProduct={selectedProduct}
        setSelectedProduct={setSelectedProduct}
        transferAmount={transferAmount}
        setTransferAmount={setTransferAmount}
        isSubmitting={isSubmitting}
        handleSearch={handleSearch}
        executeTransfer={executeTransfer}
      />

      {/* 재고 이동 로그 기록 테이블 */}
      <TransferHistoryTable
        logs={logs}
        logMonth={logMonth}
        setLogMonth={setLogMonth}
        logSearch={logSearch}
        setLogSearch={setLogSearch}
        logSortCol={logSortCol}
        setLogSortCol={setLogSortCol}
        logSortDir={logSortDir}
        setLogSortDir={setLogSortDir}
        branches={branches}
      />
      </div>
      {/* Spacer for bottom scroll padding */}
      <div className="h-[200px] shrink-0 w-full" />
    </main>
  )
}
