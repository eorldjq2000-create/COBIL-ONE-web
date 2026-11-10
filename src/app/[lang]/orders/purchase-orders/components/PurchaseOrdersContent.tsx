"use client";

import React, { useState } from "react";
import { usePurchaseOrders } from "@/hooks/usePurchaseOrders";
import { useAuth } from "@/contexts/AuthContext";
import { hasPermission } from "@/utils/permissions";
import PurchaseOrderForm from "@/components/SCM/PurchaseOrderForm";
import PurchaseOrderTable from "@/components/SCM/PurchaseOrderTable";
import { Search, Plus, X, Truck, FileSpreadsheet } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import UnreceivedReportModal from "@/components/SCM/purchase/UnreceivedReportModal";
import OrderRequestsPanel from "./OrderRequestsPanel";
import PriceContractsPanel from "./PriceContractsPanel";
import RfqPanel from "./RfqPanel";

export default function PurchaseOrdersContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const canManageWarehouse = appUser?.role === "master" || appUser?.role === "admin" || (appUser as any)?.role === "대표" || hasPermission(appUser as any, "canManageWarehouse");
  const { purchaseOrders, suppliers, loading, createPO, approvePO, getPOItems } = usePurchaseOrders();
  const [searchTerm, setSearchTerm] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<"ALL" | "UNRECEIVED">("ALL");
  const [activeTab, setActiveTab] = useState<"ORDERS" | "REQUESTS" | "CONTRACTS" | "RFQ">("ORDERS");

  const filteredOrders = purchaseOrders.filter((po) => {
    if (filterMode === "UNRECEIVED") {
      return po.status === "APPROVED" || po.status === "ISSUED" || po.status === "PENDING_INBOUND" || po.status === "PARTIALLY_RECEIVED";
    }
    return true;
  });

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 flex flex-col min-h-screen">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold flex items-center gap-3">
            <Truck className="w-8 h-8 text-blue-600" />
            {t('page.purchaseOrders.title')}
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm mt-1">{t('page.purchaseOrders.desc')}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setIsReportOpen(true)} className="bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 font-bold px-4 py-3.5 rounded-2xl flex items-center gap-2 transition-all border border-neutral-200 dark:border-neutral-700">
            <FileSpreadsheet className="w-5 h-5 text-emerald-600" />{t('미입고 보고서')}
          </button>
          <button type="button" onClick={() => setIsAdding(!isAdding)} className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-3.5 rounded-2xl flex items-center gap-2 transition-all shadow-lg shadow-blue-500/20">
            {isAdding ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}{t('page.purchaseOrders.new')}
          </button>
        </div>
      </div>

      {isAdding && <PurchaseOrderForm suppliers={suppliers} onCreate={createPO} onClose={() => setIsAdding(false)} />}

      <div className="flex items-center gap-2 mb-6">
        <button type="button" onClick={() => setActiveTab("ORDERS")} className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all ${activeTab === "ORDERS" ? "bg-blue-600 text-white shadow-md shadow-blue-500/20" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200"}`}>
          {t('발주 목록')}
        </button>
        <button type="button" onClick={() => setActiveTab("REQUESTS")} className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all ${activeTab === "REQUESTS" ? "bg-blue-600 text-white shadow-md shadow-blue-500/20" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200"}`}>
          {t('발주 요청')}
        </button>
        <button type="button" onClick={() => setActiveTab("CONTRACTS")} className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all ${activeTab === "CONTRACTS" ? "bg-blue-600 text-white shadow-md shadow-blue-500/20" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200"}`}>
          {t('단가 계약')}
        </button>
        {canManageWarehouse && (
          <button type="button" onClick={() => setActiveTab("RFQ")} className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all ${activeTab === "RFQ" ? "bg-blue-600 text-white shadow-md shadow-blue-500/20" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200"}`}>
            {t('RFQ · 견적비교')}
          </button>
        )}
      </div>

      {activeTab === "REQUESTS" ? (
        <OrderRequestsPanel />
      ) : activeTab === "CONTRACTS" ? (
        <PriceContractsPanel />
      ) : activeTab === "RFQ" ? (
        <RfqPanel onOrderCreated={() => setActiveTab("ORDERS")} />
      ) : (
        <>
          <div className="flex flex-col sm:flex-row gap-4 mb-6 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 shadow-sm">
            <div className="flex-1 relative">
              <Search className="w-5 h-5 text-neutral-400 absolute left-4 top-3.5" />
              <input type="text" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder={t('page.purchaseOrders.search')} className="w-full pl-12 pr-4 py-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm focus:border-blue-500 outline-none transition-all" />
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setFilterMode('ALL')} className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all ${filterMode === 'ALL' ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200'}`}>{t('전체')}</button>
              <button type="button" onClick={() => setFilterMode('UNRECEIVED')} className={`px-4 py-2.5 rounded-2xl text-xs font-bold transition-all ${filterMode === 'UNRECEIVED' ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-200'}`}>{t('미입고(APPROVED·PENDING_INBOUND)')}</button>
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-neutral-500">
              <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
              <p className="font-semibold">{t('page.purchaseOrders.loading')}</p>
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-20 text-center text-neutral-500">
              <Truck className="w-12 h-12 mx-auto mb-4 text-neutral-300" />
              <h4 className="font-bold text-lg mb-1">{t('page.purchaseOrders.noData')}</h4>
              <p className="text-sm">{t('page.purchaseOrders.noDataDesc')}</p>
            </div>
          ) : (
            <PurchaseOrderTable orders={filteredOrders} searchTerm={searchTerm} onGetItems={getPOItems} onApprove={approvePO} />
          )}
        </>
      )}

      <UnreceivedReportModal isOpen={isReportOpen} onClose={() => setIsReportOpen(false)} orders={purchaseOrders} getPOItems={getPOItems} />
    </main>
  );
}
