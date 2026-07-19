"use client"

import React from 'react'
import { Search, FolderOpen, Package, ArrowRightLeft, Layers, Plus } from "lucide-react"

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
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row justify-between gap-4">
        <div className="relative w-full sm:w-64">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Search className="h-4 w-4 text-gray-400" />
          </div>
          <input type="text" placeholder="제품명 / 코드 검색" value={bomSearchQuery} onChange={(e) => setBomSearchQuery(e.target.value)}
            className="pl-10 w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-white dark:bg-neutral-900 focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow" />
        </div>
        <button onClick={() => setShowBomForm(true)} className="sm:ml-auto px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold flex items-center gap-1.5 transition-all shadow-md active:scale-[0.98]">
          <Plus className="w-4 h-4" /> 신규 BOM 등록
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button onClick={() => setActiveBomWarehouseTab('all')}
          className={`flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium transition-colors whitespace-nowrap ${activeBomWarehouseTab === 'all' ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
          <FolderOpen className="w-4 h-4" /> 전체 보기
        </button>
        {warehouses.map(w => (
          <button key={w.id} onClick={() => setActiveBomWarehouseTab(w.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium transition-colors whitespace-nowrap ${activeBomWarehouseTab === w.id ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
            <FolderOpen className="w-4 h-4" /> {w.name}
          </button>
        ))}
      </div>

      {loading ? <div className="py-12 text-center text-gray-400">불러오는 중...</div> :
        filteredBoms.length === 0 ? <div className="py-12 text-center text-gray-400 bg-white dark:bg-neutral-900 rounded-xl border border-dashed border-gray-300">이 폴더에는 등록된 BOM이 없습니다.</div> :
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredBoms.map(bom => (
            <div key={bom.id} className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden shadow-sm hover:shadow transition-shadow group">
              <div className="p-4 flex items-start justify-between">
                <div className="flex items-start gap-3 cursor-pointer flex-1" onClick={() => setExpandedBom(expandedBom === bom.id ? null : bom.id)}>
                  <div className="p-2 bg-indigo-50 text-indigo-500 rounded-lg"><Package className="w-6 h-6" /></div>
                  <div>
                    <p className="font-bold text-gray-900 dark:text-white text-lg">{bom.product_name}</p>
                    <div className="flex items-center gap-2 mt-1 text-xs text-gray-500">
                      <span className="bg-gray-100 px-2 py-0.5 rounded text-gray-600 font-medium truncate">
                        {bom.warehouse_ids?.includes('ALL') ? '전체 공용' : (bom.warehouse_ids?.length > 1 ? `${warehouses.find(w => w.id === bom.warehouse_ids[0])?.name} 외` : (bom.warehouse_name || '미지정'))}
                      </span>
                      <span>{bom.product_code}</span>
                      <span>· 자재 {bom.materials?.length || 0}종</span>
                    </div>
                  </div>
                </div>
                <button onClick={(e) => { e.stopPropagation(); setShowMoveModal({ id: bom.id, warehouse_ids: bom.warehouse_ids || [] }); setMoveModalSelectedIds(bom.warehouse_ids || []) }}
                  className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors" title="이동">
                  <ArrowRightLeft className="w-5 h-5" />
                </button>
              </div>

              {expandedBom === bom.id && (
                <div className="border-t border-gray-100 p-4 bg-gray-50/50">
                  <div className="flex justify-between items-center gap-2 mb-3">
                    <p className="text-xs font-semibold text-gray-500 flex items-center gap-1"><Layers className="w-3 h-3"/> 투입 자재 목록 (1{bom.unit} 기준)</p>
                  </div>
                  <div className="space-y-2">
                    {bom.materials?.map((m: any, i: number) => (
                      <div key={i} className="flex justify-between items-center text-sm p-2 bg-white rounded border border-gray-100">
                        <span className="text-gray-700 font-medium">{m.name}</span>
                        <span className="font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded">{m.qty} {m.unit}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      }
    </div>
  )
}
