"use client";

import React, { useState } from "react";
import { usePurchaseOrders } from "@/hooks/usePurchaseOrders";
import PurchaseOrderForm from "@/components/SCM/PurchaseOrderForm";
import PurchaseOrderTable from "@/components/SCM/PurchaseOrderTable";
import { Search, Plus, X, Truck } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export default function PurchaseOrdersContent() {
  const { t } = useLanguage();
  const { purchaseOrders, suppliers, loading, createPO, approvePO, getPOItems } = usePurchaseOrders();
  const [searchTerm, setSearchTerm] = useState("");
  const [isAdding, setIsAdding] = useState(false);

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 flex flex-col min-h-screen">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold flex items-center gap-3">
            <Truck className="w-8 h-8 text-blue-600" />
            {t('page.purchaseOrders.title')}
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm mt-1">
            {t('page.purchaseOrders.desc')}
          </p>
        </div>

        <button
          onClick={() => setIsAdding(!isAdding)}
          className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-3.5 rounded-2xl flex items-center gap-2 transition-all shadow-lg shadow-blue-500/20"
        >
          {isAdding ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
          {t('page.purchaseOrders.new')}
        </button>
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
            placeholder={t('page.purchaseOrders.search')}
            className="w-full pl-12 pr-4 py-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm focus:border-blue-500 outline-none transition-all"
          />
        </div>
      </div>

      {/* Table grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-neutral-500">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="font-semibold">{t('page.purchaseOrders.loading')}</p>
        </div>
      ) : purchaseOrders.length === 0 ? (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-20 text-center text-neutral-500">
          <Truck className="w-12 h-12 mx-auto mb-4 text-neutral-300" />
          <h4 className="font-bold text-lg mb-1">{t('page.purchaseOrders.noData')}</h4>
          <p className="text-sm">{t('page.purchaseOrders.noDataDesc')}</p>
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
  );
}
