"use client"

import { useEffect, useState, Suspense } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { useMydbDashboard } from "@/hooks/useMydbDashboard"
import SubscriptionGuard from "@/components/SubscriptionGuard"

// 기존 대시보드의 재고 관련 컴포넌트를 그대로 활용합니다.
import InventoryTab from "@/components/dashboard/InventoryTab"
import InventoryItemsTable from "@/components/dashboard/InventoryItemsTable"
import LowStockAlerts from "@/components/dashboard/LowStockAlerts"
import ExpiringItemsAlerts from "@/components/dashboard/ExpiringItemsAlerts"
import PrintOptionModal from "@/components/dashboard/PrintOptionModal"

import { Package, ShieldAlert, LogOut } from "lucide-react"
import { printItems } from "@/lib/printUtils"
import { toast } from "sonner"

function WarehouseContent() {
  const router = useRouter()
  const { appUser } = useAuth()
  
  const {
    lowStockItems,
    expiringItems,
    lists,
    listCounts,
    isDownloading,
    allItems,
    allItemsSearch,
    setAllItemsSearch,
    sortColumn,
    sortDirection,
    currentPage,
    setCurrentPage,
    paginatedItems,
    totalPages,
    isPrintModalOpen,
    setIsPrintModalOpen,
    printSelectedList,
    setPrintSelectedList,
    handleSort,
    handleDownloadBackup,
  } = useMydbDashboard()

  const [greetingMessage, setGreetingMessage] = useState("")
  const [mounted, setMounted] = useState(false)
  const isCEO = appUser?.rank === "대표"

  useEffect(() => {
    setMounted(true)
    if (isCEO) {
      setGreetingMessage("재고 및 창고 현황을 실시간으로 확인하세요. 📦")
    }
  }, [isCEO])

  if (appUser?.role === "personal" || !appUser?.company_code) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <ShieldAlert className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">접근 권한이 없습니다</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          소속된 회사가 없거나 접근 권한이 부족합니다.
        </p>
      </div>
    )
  }

  const handlePrint = () => {
    let itemsToPrint = allItems
    let title = "전체 창고 재고 내역"
    
    if (printSelectedList !== "all") {
      itemsToPrint = allItems.filter(item => item.list_id === printSelectedList)
      const listName = lists.find(l => l.list_id === printSelectedList)?.list_name || "알 수 없는 창고"
      title = `[${listName}] 창고 재고 내역`
    }

    if (itemsToPrint.length === 0) {
      toast.error("인쇄할 재고 데이터가 없습니다.")
      return
    }

    printItems(title, itemsToPrint)
    setIsPrintModalOpen(false)
  }

  return (
    <div className={`p-4 md:p-6 w-full max-w-none space-y-6 select-none transition-all duration-[650ms] ease-out ${
      mounted ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
    }`}>
      {/* Header */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-blue-50 dark:bg-blue-900/30 rounded-lg text-blue-600">
            <Package className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">재고 대시보드</h1>
            <p className="text-xs text-gray-400 mt-0.5">전사 자재 총괄 현황 및 요약 대시보드</p>
          </div>
        </div>
      </div>

      <div className="space-y-6 animate-in fade-in duration-300">
        <InventoryTab
          isCEO={isCEO}
          greetingMessage={greetingMessage}
          lists={lists}
          listCounts={listCounts}
          allItems={allItems}
          isDownloading={isDownloading}
          setIsPrintModalOpen={setIsPrintModalOpen}
          handleDownloadBackup={handleDownloadBackup}
        />
        <InventoryItemsTable
          allItemsSearch={allItemsSearch}
          setAllItemsSearch={setAllItemsSearch}
          paginatedItems={paginatedItems}
          lists={lists}
          handleSort={handleSort}
          sortColumn={sortColumn}
          sortDirection={sortDirection}
          totalPages={totalPages}
          currentPage={currentPage}
          setCurrentPage={setCurrentPage}
          totalCount={allItems.length}
          itemsPerPage={50}
        />
        {(lowStockItems.length > 0 || expiringItems.length > 0) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {lowStockItems.length > 0 && <LowStockAlerts lowStockItems={lowStockItems} lists={lists} />}
            {isCEO && expiringItems.length > 0 && <ExpiringItemsAlerts expiringItems={expiringItems} lists={lists} />}
          </div>
        )}
      </div>

      {/* Print Configuration Dialog */}
      <PrintOptionModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        printSelectedList={printSelectedList}
        setPrintSelectedList={setPrintSelectedList}
        lists={lists}
        handlePrint={handlePrint}
      />
    </div>
  )
}

export default function WarehousePage() {
  return (
    <SubscriptionGuard moduleId="core">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">로딩 중...</div>}>
        <WarehouseContent />
      </Suspense>
    </SubscriptionGuard>
  )
}
