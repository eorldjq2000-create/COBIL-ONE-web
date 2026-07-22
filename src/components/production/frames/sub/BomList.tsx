"use client"

import React from 'react'
import { Search, FolderOpen, Package, ArrowRightLeft, Layers, Plus, ChevronDown } from "lucide-react"
import GooDropdown from "@/components/ui/GooDropdown"
import { useLanguage } from "@/contexts/LanguageContext";

interface BomListProps {
  boms: any[]
  warehouses: any[]
  loading: boolean
  bomSearchQuery: string
  setBomSearchQuery: (v: string) => void
  activeBomWarehouseTab: string
  setActiveBomWarehouseTab: (v: string) => void
  filteredBoms: any[]
  expandedBom: string | null
  setExpandedBom: (v: string | null) => void
  setShowBomForm: (v: boolean) => void
  setShowMoveModal: (v: any) => void
  setMoveModalSelectedIds: React.Dispatch<React.SetStateAction<string[]>>
}

export default function BomList({
  warehouses,
  loading,
  bomSearchQuery,
  setBomSearchQuery,
  activeBomWarehouseTab,
  setActiveBomWarehouseTab,
  filteredBoms,
  expandedBom,
  setExpandedBom,
  setShowBomForm,
  setShowMoveModal,
  setMoveModalSelectedIds
}: BomListProps) {
    const { t } = useLanguage();
  const warehouseDropdownOptions = [
    { label: '전체 폴더 보기', value: 'all', icon: FolderOpen },
    ...warehouses.map(w => ({
      label: w.name,
      value: w.id,
      icon: Package
    }))
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row justify-between gap-4 items-center">
        <div className="relative w-full sm:w-64">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Search className="h-4 w-4 text-gray-400" />
          </div>
          <input 
            type="text" 
            placeholder={t('제품명 / 코드 검색...')} 
            value={bomSearchQuery} 
            onChange={(e) => setBomSearchQuery(e.target.value)}
            className="pl-10 w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-white dark:bg-neutral-900 focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow" 
          />
        </div>

        {/* Gooey Animation Fluid Dropdown for Warehouse filter */}
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <GooDropdown 
            options={warehouseDropdownOptions}
            value={activeBomWarehouseTab}
            onChange={(val) => setActiveBomWarehouseTab(val)}
          />

          <button 
            onClick={() => setShowBomForm(true)} 
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold flex items-center gap-1.5 transition-all shadow-md active:scale-[0.98] shrink-0"
          >
            <Plus className="w-4 h-4" /> {t('신규 BOM 등록')}</button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-gray-400">{t('BOM 자재명세서 불러오는 중...')}</div>
      ) : filteredBoms.length === 0 ? (
        <div className="py-12 text-center text-gray-400 bg-white dark:bg-neutral-900 rounded-xl border border-dashed border-gray-300">
          {t('이 폴더에는 등록된 BOM 자재명세서가 없습니다.')}</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredBoms.map(bom => (
            <div key={bom.id} className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden shadow-sm hover:shadow transition-all group">
              <div className="p-4 flex items-start justify-between">
                <div className="flex items-start gap-3 cursor-pointer flex-1" onClick={() => setExpandedBom(expandedBom === bom.id ? null : bom.id)}>
                  <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-500 rounded-lg">
                    <Package className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="font-bold text-gray-900 dark:text-white text-base">{bom.product_name}</p>
                    <div className="flex items-center gap-2 mt-1 text-xs text-gray-500 flex-wrap">
                      <span className="bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded font-semibold truncate">
                        {bom.warehouse_ids?.includes('ALL') ? '전체 공용' : (bom.warehouse_ids?.length > 1 ? `${warehouses.find(w => w.id === bom.warehouse_ids[0])?.name} 외` : (bom.warehouse_name || '미지정'))}
                      </span>
                      <span>{t('코드:')}{bom.product_code}</span>
                      <span>{t('· 자재')}{bom.materials?.length || 0}{t('종')}</span>
                    </div>
                  </div>
                </div>

                <button 
                  onClick={(e) => { 
                    e.stopPropagation(); 
                    setShowMoveModal({ id: bom.id, warehouse_ids: bom.warehouse_ids || [] }); 
                    setMoveModalSelectedIds(bom.warehouse_ids || []);
                  }}
                  className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-neutral-800 rounded-lg transition-colors" 
                  title={t('이동')}
                >
                  <ArrowRightLeft className="w-4 h-4" />
                </button>
              </div>

              {expandedBom === bom.id && (
                <div className="border-t border-gray-100 dark:border-neutral-800 p-4 bg-gray-50/50 dark:bg-neutral-950 animate-in fade-in">
                  <div className="flex justify-between items-center gap-2 mb-3">
                    <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5 text-indigo-500"/> {t('하위 투입 원부자재 목록 (1')}{bom.unit || '개'} {t('기준)')}</p>
                  </div>
                  <div className="space-y-1.5">
                    {bom.materials?.map((m: any, i: number) => (
                      <div key={i} className="flex justify-between items-center text-xs p-2 bg-white dark:bg-neutral-900 rounded-lg border border-gray-100 dark:border-neutral-800">
                        <span className="text-gray-800 dark:text-gray-200 font-medium">{m.name}</span>
                        <span className="font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 px-2 py-0.5 rounded">
                          {m.qty} {m.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
