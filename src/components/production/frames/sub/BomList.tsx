"use client"

import React from 'react'
import { Search, FolderOpen, Package, ArrowRightLeft, Layers, Plus, ChevronDown } from "lucide-react"
import GooDropdown from "@/components/ui/GooDropdown"
import { useLanguage } from "@/contexts/LanguageContext";
import { useMasterItems } from "@/hooks/useMasterItems";
import { useBomMaterialCost } from "@/hooks/production/useBomMaterialCost";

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
  const { items: masterItems } = useMasterItems();
  const { getBomCost } = useBomMaterialCost(masterItems);
  const formatWon = (val: number) => val.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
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
          {filteredBoms.map((bom) => {
            const costInfo = getBomCost(bom);
            const isExpanded = expandedBom === bom.id;
            return (
              <div
                key={bom.id}
                className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800
                  overflow-hidden shadow-sm hover:shadow transition-all group"
              >
                <div className="p-4 flex items-start justify-between">
                  <div
                    className="flex items-start gap-3 cursor-pointer flex-1"
                    onClick={() => setExpandedBom(isExpanded ? null : bom.id)}
                  >
                    <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-500 rounded-lg">
                      <Package className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="font-bold text-gray-900 dark:text-white text-base">{bom.product_name}</p>
                      <div className="flex items-center gap-2 mt-1 text-xs text-gray-500 flex-wrap">
                        <span className="bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 px-2 py-0.5 rounded font-semibold truncate">
                          {bom.warehouse_ids?.includes('ALL')
                            ? t('전체 공용')
                            : (bom.warehouse_ids?.length > 1
                              ? `${warehouses.find((w: { id: string; name: string }) => w.id === bom.warehouse_ids[0])?.name || ''} 외`
                              : (bom.warehouse_name || t('미지정')))}
                        </span>
                        <span>{t('코드:')}{bom.product_code}</span>
                        <span>{t('· 자재')}{bom.materials?.length || 0}{t('종')}</span>
                      </div>
                      <div className="mt-1.5 flex items-center gap-1.5 text-xs">
                        <span className="font-semibold text-gray-600 dark:text-gray-400">{t('재료비:')}</span>
                        <span className="font-bold text-indigo-600 dark:text-indigo-400">
                          {formatWon(costInfo.totalCost)} {t('원')}
                        </span>
                        {costInfo.hasMissingCost && (
                          <span className="text-[11px] text-amber-500 bg-amber-50 dark:bg-amber-900/20 px-1.5 py-0.5 rounded font-medium">
                            {t('일부 단가 없음')}
                          </span>
                        )}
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

                {isExpanded && (
                  <div className="border-t border-gray-100 dark:border-neutral-800 p-4 bg-gray-50/50 dark:bg-neutral-950 animate-in fade-in">
                    <div className="flex justify-between items-center gap-2 mb-3">
                      <p className="text-xs font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-1">
                        <Layers className="w-3.5 h-3.5 text-indigo-500" /> {t('하위 투입 원부자재 목록 (1')}{bom.unit || '개'} {t('기준)')}
                      </p>
                      <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                        {t('재료비 합계:')} {formatWon(costInfo.totalCost)} {t('원')}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left">
                        <thead>
                          <tr className="text-gray-400 border-b border-gray-200 dark:border-neutral-800">
                            <th className="pb-1.5 font-medium">{t('자재명')}</th>
                            <th className="pb-1.5 font-medium">{t('SKU')}</th>
                            <th className="pb-1.5 font-medium text-right">{t('소요량')}</th>
                            <th className="pb-1.5 font-medium text-right">{t('단가')}</th>
                            <th className="pb-1.5 font-medium text-right">{t('금액')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100 dark:divide-neutral-800/60">
                          {costInfo.items.map((m, i) => (
                            <tr key={i} className="hover:bg-white dark:hover:bg-neutral-900 transition-colors">
                              <td className="py-2 font-medium text-gray-800 dark:text-gray-200">{m.name}</td>
                              <td className="py-2 text-gray-400 font-mono text-[11px]">{m.sku || '-'}</td>
                              <td className="py-2 text-right text-gray-600 dark:text-gray-400">{m.qty} {m.unit || ''}</td>
                              <td className="py-2 text-right text-gray-600 dark:text-gray-400">
                                {m.unitCost != null ? `${formatWon(m.unitCost)} ${t('원')}` : <span className="text-amber-500">{t('단가 없음')}</span>}
                              </td>
                              <td className="py-2 text-right font-semibold text-indigo-600 dark:text-indigo-400">
                                {m.cost != null ? `${formatWon(m.cost)} ${t('원')}` : '-'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  )
}
