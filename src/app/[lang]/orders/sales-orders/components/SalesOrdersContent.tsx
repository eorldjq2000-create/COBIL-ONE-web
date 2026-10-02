"use client";

import React, { useState } from "react";
import { useSalesOrders } from "@/hooks/useSalesOrders";
import SalesOrderForm from "@/components/SCM/SalesOrderForm";
import SalesOrderTable from "@/components/SCM/SalesOrderTable";
import { Search, Plus, X, ShoppingBag } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { toCopyDraft, SalesOrderCopyDraft } from "@/components/SCM/salesOrderCopy";
import { SalesOrder, OrderItem } from "@/hooks/useSalesOrders";

export default function SalesOrdersContent() {
  const { t } = useLanguage();
  const { salesOrders, clients, loading, createOrder, getOrderItems } = useSalesOrders();
  const [searchTerm, setSearchTerm] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [copyDraft, setCopyDraft] = useState<SalesOrderCopyDraft | null>(null);
  const [formKey, setFormKey] = useState(0);

  const handleStartNew = () => {
    setCopyDraft(null);
    setFormKey((k) => k + 1);
    setIsAdding(true);
  };

  const handleCopyOrder = (order: SalesOrder, items: OrderItem[]) => {
    const draft = toCopyDraft(order, items);
    setCopyDraft(draft);
    setFormKey((k) => k + 1);
    setIsAdding(true);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 flex flex-col min-h-screen">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold flex items-center gap-3">
            <ShoppingBag className="w-8 h-8 text-blue-600" />
            {t('page.salesOrders.title')}
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm mt-1">
            {t('page.salesOrders.desc')}
          </p>
        </div>

        <button
          type="button"
          onClick={isAdding ? () => setIsAdding(false) : handleStartNew}
          className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-3.5 rounded-2xl flex items-center gap-2 transition-all shadow-lg shadow-blue-500/20"
        >
          {isAdding ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
          {t('page.salesOrders.new')}
        </button>
      </div>

      {/* Add Form */}
      {isAdding && (
        <SalesOrderForm
          key={formKey}
          clients={clients}
          onCreate={createOrder}
          onClose={() => {
            setIsAdding(false);
            setCopyDraft(null);
          }}
          initialDraft={copyDraft || undefined}
        />
      )}

      {/* Search / Filter Row */}
      <div className="flex gap-4 mb-6 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 shadow-sm">
        <div className="flex-1 relative">
          <Search className="w-5 h-5 text-neutral-400 absolute left-4 top-3.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder={t('page.salesOrders.search')}
            className="w-full pl-12 pr-4 py-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm focus:border-blue-500 outline-none transition-all"
          />
        </div>
      </div>

      {/* Table grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-neutral-500">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="font-semibold">{t('page.salesOrders.loading')}</p>
        </div>
      ) : salesOrders.length === 0 ? (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-20 text-center text-neutral-500">
          <ShoppingBag className="w-12 h-12 mx-auto mb-4 text-neutral-300" />
          <h4 className="font-bold text-lg mb-1">{t('page.salesOrders.noData')}</h4>
          <p className="text-sm">{t('page.salesOrders.noDataDesc')}</p>
        </div>
      ) : (
        <SalesOrderTable
          orders={salesOrders}
          searchTerm={searchTerm}
          onGetItems={getOrderItems}
          onCopyOrder={handleCopyOrder}
        />
      )}
    </main>
  );
}
