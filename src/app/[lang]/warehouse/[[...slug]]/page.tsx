"use client";

import { useEffect, useState, useMemo, Suspense } from "react";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useMydbDashboard } from "@/hooks/useMydbDashboard";
import { hasPermission } from "@/utils/permissions";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import InventoryTab from "@/components/dashboard/InventoryTab";
import InventoryItemsTable from "@/components/dashboard/InventoryItemsTable";
import LowStockAlerts from "@/components/dashboard/LowStockAlerts";
import ExpiringItemsAlerts from "@/components/dashboard/ExpiringItemsAlerts";
import PrintOptionModal from "@/components/dashboard/PrintOptionModal";
import { Package, ShieldAlert } from "lucide-react";
import { printItems } from "@/lib/printUtils";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import Footer from "@/components/Footer";
import { getPlanLimits } from "@/lib/planLimits";
import TransactionsContent from "@/components/warehouse/TransactionsContent";
import BranchTransferContent from "@/components/warehouse/BranchTransferContent";
import ClientsContent from "@/components/warehouse/ClientsContent";
import { useLanguage } from "@/contexts/LanguageContext";

const WarehouseLocationRackView = dynamic(
  () => import("@/components/warehouse/WarehouseLocationRackView"),
  {
    ssr: false,
    loading: () => <div className="h-64 flex items-center justify-center text-sm font-bold text-neutral-400">3D/Isometric 랙 위치 맵 로딩 중...</div>
  }
);

function WarehouseFeed() {
  const router = useRouter();
  const { t } = useLanguage();
  const params = useParams();
  const searchParams = useSearchParams();
  const slug = params?.slug as string[] | undefined;
  const tabParam = searchParams.get("tab");

  // ?tab= 쿼리 파라미터를 snapScroll id로 매핑
  const TAB_TO_FRAME: Record<string, string> = {
    transactions: "warehouse-transactions",
    transfer: "warehouse-branch-transfer",
    clients: "warehouse-clients",
  };

  const initialId = useMemo(() => {
    if (tabParam) {
      return TAB_TO_FRAME[tabParam] || "warehouse-dashboard";
    }
    if (slug && slug[0]) {
      return `warehouse-${slug[0]}`;
    }
    return "warehouse-dashboard";
  }, [tabParam, slug]);

  // Legacy URL Fallback (리다이렉트 방어 로직)
  // 사용자가 기존에 북마크한 /warehouse?tab=transfer 등으로 접근 시 대응하는 Path URL로 Replace
  useEffect(() => {
    if (tabParam && TAB_TO_FRAME[tabParam]) {
      const route = TAB_TO_FRAME[tabParam].replace("warehouse-", "");
      router.replace(`/warehouse/${route}`);
    }
  }, [tabParam, router]);

  const { appUser } = useAuth();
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
  } = useMydbDashboard();

  const [greetingMessage, setGreetingMessage] = useState("");
  const [mounted, setMounted] = useState(false);
  const isCEO = appUser?.rank === "대표";

  const canViewTransactions = hasPermission(appUser, 'canViewTransactions', appUser?.companyDefaultWriteRank);
  const canViewClients = hasPermission(appUser, 'canViewClients', appUser?.companyDefaultWriteRank);
  const planLimits = getPlanLimits(appUser?.planType);
  const showClients = planLimits.canUseClients && canViewClients;

  useEffect(() => {
    const globalFooter = document.getElementById("global-footer");
    if (globalFooter) globalFooter.style.display = "none";
    return () => {
      if (globalFooter) globalFooter.style.display = "";
    };
  }, []);

  useEffect(() => {
    setMounted(true);
    if (isCEO) {
      setGreetingMessage("재고 및 창고 현황을 실시간으로 확인하세요. 📦");
    }
  }, [isCEO]);

  if (appUser?.role === "personal" || !appUser?.company_code) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <ShieldAlert className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          {t('소속된 회사가 없거나 접근 권한이 부족합니다.')}</p>
      </div>
    );
  }

  const handlePrint = () => {
    let itemsToPrint = allItems;
    let title = "전체 창고 재고 내역";
    
    if (printSelectedList !== "all") {
      itemsToPrint = allItems.filter(item => item.list_id === printSelectedList);
      const listName = lists.find(l => l.list_id === printSelectedList)?.list_name || "알 수 없는 창고";
      title = `[${listName}] 창고 재고 내역`;
    }

    if (itemsToPrint.length === 0) {
      toast.error("인쇄할 재고 데이터가 없습니다.");
      return;
    }

    printItems(title, itemsToPrint);
    setIsPrintModalOpen(false);
  };

  const handleSnapChange = (id: string) => {
    const route = id.replace("warehouse-", "");
    const newUrl = (route === "dashboard" || route === "summary") ? "/warehouse" : `/warehouse/${route}`;
    if (window.location.pathname + window.location.search !== newUrl) {
      window.history.replaceState(null, '', newUrl);
      window.dispatchEvent(new Event('snap-route-changed'));
    }
  };

  return (
    <div className={`w-full max-w-none select-none transition-all duration-[650ms] ease-out ${
      mounted ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
    }`}>
      <SnapScrollContainer 
        initialId={initialId} 
        onSnapChange={handleSnapChange}
        className={isPrintModalOpen ? "!snap-none" : ""}
      >
        {/* Frame 1: 대시보드 메인 */}
        <section 
          id="warehouse-dashboard"
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6 md:space-y-8">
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

            {/* 3D/Isometric 랙 위치 트래킹 조감도 마운트 (개발 예정으로 숨김 처리) */}
            {/* <WarehouseLocationRackView /> */}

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

            {/* Spacer for bottom scroll padding */}
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>

        {/* Frame 2: 입출고 내역 */}
        {canViewTransactions && (
          <section 
            id="warehouse-transactions"
            className="w-full h-[100dvh] shrink-0 overflow-hidden"
            style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
          >
            <TransactionsContent />
          </section>
        )}

        {/* Frame 3: 지점 간 재고 이동 */}
        <section 
          id="warehouse-branch-transfer"
          className="w-full h-[100dvh] shrink-0 overflow-hidden"
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <BranchTransferContent />
        </section>

        {/* Frame 4: 거래처 관리 */}
        {showClients && (
          <section 
            id="warehouse-clients"
            className="w-full h-[100dvh] shrink-0 overflow-hidden"
            style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
          >
            <ClientsContent />
          </section>
        )}

        {/* 푸터 슬라이드 */}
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
  );
}

export default function WarehousePage() {
  const { t } = useLanguage();
  return (
    <SubscriptionGuard moduleId="core">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">{t('로딩 중...')}</div>}>
        <WarehouseFeed />
      </Suspense>
    </SubscriptionGuard>
  );
}
