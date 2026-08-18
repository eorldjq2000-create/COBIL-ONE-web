"use client";

import React, { useState } from "react";
import { useMasterItems } from "@/hooks/useMasterItems";
import MasterItemForm from "@/components/inventory/MasterItemForm";
import MasterItemTable from "@/components/inventory/MasterItemTable";
import { Package, Plus, Search, X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export default function MasterItemsContent() {
  const { t } = useLanguage();
  const { warehouses, items, loading, addItem, editItem, deleteItem } = useMasterItems();
  const [selectedWarehouseFilter, setSelectedWarehouseFilter] = useState("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [isAdding, setIsAdding] = useState(false);

  // Filter items
  const filteredItems = items.filter(item => {
    const matchWarehouse = selectedWarehouseFilter === "ALL" || item.listId === selectedWarehouseFilter;
    const matchSearch = item.item_name.toLowerCase().includes(searchTerm.toLowerCase()) || 
                        item.sku_code.toLowerCase().includes(searchTerm.toLowerCase());
    return matchWarehouse && matchSearch;
  });

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 flex flex-col min-h-screen">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-extrabold flex items-center gap-3">
            <Package className="w-8 h-8 text-blue-600" />
            {t('통합 품목대장 마스터')}
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 text-sm mt-1">
            {t('전사 창고에 등록된 품목 기초 정보, 안전 재고, 마스터 단가를 일괄 관리합니다.')}
          </p>
        </div>

        <button
          onClick={() => setIsAdding(!isAdding)}
          className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-5 py-3 rounded-xl flex items-center gap-2 transition-all shadow-lg shadow-blue-500/20"
        >
          {isAdding ? <X className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
          {t('신규 마스터 품목 등록')}
        </button>
      </div>

      {/* Add New Item Panel */}
      {isAdding && warehouses.length > 0 && (
        <MasterItemForm
          warehouses={warehouses}
          onAdd={addItem}
          onClose={() => setIsAdding(false)}
        />
      )}

      {isAdding && warehouses.length === 0 && (
        <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-2xl p-6 mb-6 text-center text-amber-700 dark:text-amber-400 text-sm font-medium">
          {t('먼저 창고를 등록해야 품목을 추가할 수 있습니다. 왼쪽 사이드바의 "창고 추가" 메뉴에서 창고를 먼저 만들어주세요.')}
        </div>
      )}

      {/* Filter / Search Row */}
      <div className="flex flex-col md:flex-row gap-4 mb-6 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-5 shadow-sm">
        <div className="flex-1 relative">
          <Search className="w-5 h-5 text-neutral-400 absolute left-4 top-3.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder={t('품목명 또는 바코드/SKU 검색...')}
            className="w-full pl-12 pr-4 py-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm focus:border-blue-500 outline-none transition-all"
          />
        </div>
        <div className="w-full md:w-64">
          <select
            value={selectedWarehouseFilter}
            onChange={e => setSelectedWarehouseFilter(e.target.value)}
            className="w-full p-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-transparent text-sm"
          >
            <option value="ALL">{t('전체 창고 자재 조회')}</option>
            {warehouses.map(wh => (
              <option key={wh.id} value={wh.id}>{wh.list_name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Table grid */}
      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 text-neutral-500">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mb-4"></div>
          <p className="font-semibold">{t('품목대장을 불러오는 중...')}</p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-20 text-center text-neutral-500">
          <Package className="w-12 h-12 mx-auto mb-4 text-neutral-300" />
          <h4 className="font-bold text-lg mb-1">{t('등록된 품목이 없습니다.')}</h4>
          <p className="text-sm">{t('신규 마스터 품목 등록 단추를 눌러 첫 품목 코드를 등록해 보세요.')}</p>
        </div>
      ) : (
        <MasterItemTable
          items={filteredItems}
          onEdit={editItem}
          onDelete={deleteItem}
        />
      )}
    </main>
  );
}
