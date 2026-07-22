"use client"

import { useState } from "react"
import { usePurchaseOrders } from "@/hooks/usePurchaseOrders"
import PurchaseOrderForm from "@/components/SCM/PurchaseOrderForm"
import PurchaseOrderTable from "@/components/SCM/PurchaseOrderTable"
import { Search, Plus, X, Truck } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext";

export default function PurchaseOrdersPage() {
    const { t } = useLanguage();
  const { purchaseOrders, suppliers, loading, createPO, approvePO, getPOItems } = usePurchaseOrders()
  const [searchTerm, setSearchTerm] = useState("")
  const [isAdding, setIsAdding] = useState(false)

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 flex flex-col min-h-screen">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold flex items-center gap-3">
            <Truck className="w-8 h-8 text-blue-600" />
            {t('발주(PO) 및 구매 기안')}</h1>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm mt-1">
            {t('부서별 구매 요청을 접수하여 공급사로 발송될 발주서(PO)를 상신하고, 승인 시 입고대기(PENDING_INBOUND)로 자동 전환합니다.')}</p>
        </div>

        <button
          onClick={() => setIsAdding(!isAdding)}
          className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-3.5 rounded-2xl flex items-center gap-2 transition-all shadow-lg shadow-blue-500/20"
        >
          {isAdding ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
          {t('신규 구매/발주 기안')}</button>
      </div>

      {/* Add Form */}
      {isAdding && (
        <PurchaseOrderForm
          suppliers={suppliers}
          onCreate={createPO}
          onClose={() => setIsAdding(false)}
        />
      )}

      {/* Search Bar */}
      <div className="flex gap-4 mb-6 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 shadow-sm">
        <div className="flex-1 relative">
          <Search className="w-5 h-5 text-neutral-400 absolute left-4 top-3.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder={t('발주번호 또는 공급처명 검색...')}
            className="w-full pl-12 pr-4 py-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm focus:border-blue-500 outline-none transition-all"
          />
        </div>
      </div>

      {/* Table grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-neutral-500">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="font-semibold">{t('발주 목록을 불러오는 중...')}</p>
        </div>
      ) : purchaseOrders.length === 0 ? (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-20 text-center text-neutral-500">
          <Truck className="w-12 h-12 mx-auto mb-4 text-neutral-300" />
          <h4 className="font-bold text-lg mb-1">{t('상신된 발주 내역이 존재하지 않습니다.')}</h4>
          <p className="text-sm">{t('신규 구매/발주 기안 단추를 눌러 첫 발주요청 건을 작성해 보세요.')}</p>
        </div>
      ) : (
        <PurchaseOrderTable
          orders={purchaseOrders}
          searchTerm={searchTerm}
          onGetItems={getPOItems}
          onApprove={approvePO}
        />
      )}
    </main>
  )
}
