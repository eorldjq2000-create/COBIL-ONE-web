"use client"

import { useEffect, useState, Suspense } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/contexts/AuthContext"
import { useMydbDashboard } from "@/hooks/useMydbDashboard"
import SubscriptionGuard from "@/components/SubscriptionGuard"

// 기존 대시보드의 재고 관련 컴포넌트를 그대로 활용합니다.
import SnapScrollContainer from "@/components/common/SnapScrollContainer"
import DetailDashboardTemplate from "@/components/common/DetailDashboardTemplate"
import InventoryTab from "@/components/dashboard/InventoryTab"
import InventoryItemsTable from "@/components/dashboard/InventoryItemsTable"
import LowStockAlerts from "@/components/dashboard/LowStockAlerts"
import ExpiringItemsAlerts from "@/components/dashboard/ExpiringItemsAlerts"
import PrintOptionModal from "@/components/dashboard/PrintOptionModal"

import { Package, ShieldAlert, LogOut } from "lucide-react"
import { printItems } from "@/lib/printUtils"
import { toast } from "sonner"
import Footer from "@/components/Footer"
import { useParams } from "next/navigation"
import { getPlanLimits } from "@/lib/planLimits"
import TransactionsContent from "@/components/warehouse/TransactionsContent"
import BranchTransferContent from "@/components/warehouse/BranchTransferContent"
import ClientsContent from "@/components/warehouse/ClientsContent"
import { useLanguage } from "@/contexts/LanguageContext";

function WarehouseFeed() {
    const { t } = useLanguage();
  const router = useRouter()
  const { appUser } = useAuth()
  
  // URL에서 slug 파싱하여 초기 활성화 슬라이드 결정
  const params = useParams()
  const slug = params?.slug as string[] | undefined
  const initialId = slug ? `warehouse-${slug[0]}` : "warehouse-dashboard"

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

  const canViewTransactions = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewTransactions !== false;
  const canViewClients = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.custom_permissions?.canViewClients !== false;
  const planLimits = getPlanLimits(appUser?.planType)
  const showClients = planLimits.canUseClients && canViewClients;

  useEffect(() => {
    // 푸터 숨김 처리
    const globalFooter = document.getElementById("global-footer")
    if (globalFooter) globalFooter.style.display = "none"
    return () => {
      if (globalFooter) globalFooter.style.display = ""
    }
  }, [])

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
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          {t('소속된 회사가 없거나 접근 권한이 부족합니다.')}</p>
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

  // 스냅 뷰 변경 시 URL 업데이트 핸들러
  const handleSnapChange = (id: string) => {
    // id 형식: warehouse-dashboard, warehouse-transactions, warehouse-branch-transfer ...
    const route = id.replace("warehouse-", "")
    const newUrl = (route === "dashboard" || route === "summary") ? "/warehouse" : `/warehouse/${route}`
    // Next.js 라우터를 사용하면 리렌더링 및 데이터 재호출(2번 불러옴) 현상이 발생하므로 네이티브 브라우저 API 사용
    window.history.replaceState(null, "", newUrl)
  }

  return (
    <div className={`w-full max-w-none select-none transition-all duration-[650ms] ease-out ${
      mounted ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
    }`}>
      <SnapScrollContainer initialId={initialId} onSnapChange={handleSnapChange}>
        {/* Frame 1: 대시보드 메인 (원본 디자인 복구) */}
        <section 
          id="warehouse-dashboard"
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8">
            <div className="min-h-full space-y-6 md:space-y-8">
            {/* Header */}
            <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-blue-50 dark:bg-blue-900/30 rounded-lg text-blue-600">
                  <Package className="w-6 h-6" />
                </div>
                <div>
                  <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">{t('재고 대시보드')}</h1>
                  <p className="text-xs text-gray-400 mt-0.5">{t('전사 자재 총괄 현황 및 요약 대시보드')}</p>
                </div>
              </div>
            </div>
            
            {/* KPI Summary */}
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

            {/* Data Table */}
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('전체 재고 리스트')}</h2>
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
            </div>

            {/* Alerts */}
            {(lowStockItems.length > 0 || expiringItems.length > 0) && (
              <div className="space-y-4 pt-4 border-t border-neutral-200 dark:border-neutral-800">
                <h2 className="text-lg font-bold text-red-500">{t('주의 및 경고 현황')}</h2>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {lowStockItems.length > 0 && <LowStockAlerts lowStockItems={lowStockItems} lists={lists} />}
                  {isCEO && expiringItems.length > 0 && <ExpiringItemsAlerts expiringItems={expiringItems} lists={lists} />}
                </div>
              </div>
            )}
            </div>

            {/* Spacer for bottom scroll padding */}
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>

        {/* Frame 2: 입출고 내역 (Step 1 통합) */}
        {canViewTransactions && (
          <section 
            id="warehouse-transactions"
            className="w-full h-[100dvh] shrink-0 overflow-hidden"
            style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
          >
            <TransactionsContent />
          </section>
        )}

        {/* Frame 3: 지점 간 재고 이동 (Step 2 통합) */}
        <section 
          id="warehouse-branch-transfer"
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <BranchTransferContent />
        </section>

        {/* Frame 4: 거래처 관리 (Step 3 통합) */}
        {showClients && (
          <section 
            id="warehouse-clients"
            className="w-full h-[100dvh] shrink-0 overflow-hidden"
            style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
          >
            <ClientsContent />
          </section>
        )}

        {/* 푸터 슬라이드: 마지막에 부드럽게 이어지도록 포함 */}
        <section 
          id="warehouse-footer"
          className="w-full shrink-0 bg-gray-900"
          style={{ scrollSnapAlign: "end" }}
        >
          <Footer />
        </section>
      </SnapScrollContainer>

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
    const { t } = useLanguage();
  return (
    <SubscriptionGuard moduleId="core">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">{t('로딩 중...')}</div>}>
        <WarehouseFeed />
      </Suspense>
    </SubscriptionGuard>
  )
}
