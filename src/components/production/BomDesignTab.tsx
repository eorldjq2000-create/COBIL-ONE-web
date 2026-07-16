"use client"

import React from 'react'
import { Search, FolderOpen, Package, ArrowRightLeft, Layers, Plus, X } from "lucide-react"
import { BomFormType } from "@/hooks/useProduction"

interface BomDesignTabProps {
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
  showBomForm: boolean
  setShowBomForm: (v: boolean) => void
  bomForm: BomFormType
  setBomForm: React.Dispatch<React.SetStateAction<BomFormType>>
  handleBomAdd: (e: React.FormEvent) => void
  showMoveModal: { id: string, warehouse_ids: string[] } | null
  setShowMoveModal: (v: any) => void
  moveModalSelectedIds: string[]
  setMoveModalSelectedIds: React.Dispatch<React.SetStateAction<string[]>>
  handleBomMove: (bomId: string, warehouseIds: string[]) => void
}

export default function BomDesignTab({
  boms,
  warehouses,
  loading,
  bomSearchQuery,
  setBomSearchQuery,
  activeBomWarehouseTab,
  setActiveBomWarehouseTab,
  filteredBoms,
  expandedBom,
  setExpandedBom,
  showBomForm,
  setShowBomForm,
  bomForm,
  setBomForm,
  handleBomAdd,
  showMoveModal,
  setShowMoveModal,
  moveModalSelectedIds,
  setMoveModalSelectedIds,
  handleBomMove
}: BomDesignTabProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row justify-between gap-4">
        <div className="relative w-full sm:w-64">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Search className="h-4 w-4 text-gray-400" />
          </div>
          <input
            type="text"
            placeholder="제품명 / 코드 검색"
            value={bomSearchQuery}
            onChange={(e) => setBomSearchQuery(e.target.value)}
            className="pl-10 w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-white dark:bg-neutral-900 focus:ring-2 focus:ring-indigo-500 outline-none transition-shadow"
          />
        </div>
        <button
          onClick={() => setShowBomForm(true)}
          className="sm:ml-auto px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold flex items-center gap-1.5 transition-all shadow-md active:scale-[0.98]"
        >
          <Plus className="w-4 h-4" /> 신규 BOM 등록
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setActiveBomWarehouseTab('all')}
          className={`flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium transition-colors whitespace-nowrap ${activeBomWarehouseTab === 'all' ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30' : 'border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-neutral-700 dark:text-gray-300'}`}
        >
          <FolderOpen className="w-4 h-4" /> 전체 보기
        </button>
        {warehouses.map(w => (
          <button
            key={w.id}
            onClick={() => setActiveBomWarehouseTab(w.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-full border text-sm font-medium transition-colors whitespace-nowrap ${activeBomWarehouseTab === w.id ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30' : 'border-gray-200 text-gray-600 hover:bg-gray-50 dark:border-neutral-700 dark:text-gray-300'}`}
          >
            <FolderOpen className="w-4 h-4" /> {w.name}
          </button>
        ))}
      </div>

      {loading ? <div className="py-12 text-center text-gray-400">불러오는 중...</div> :
        filteredBoms.length === 0 ? <div className="py-12 text-center text-gray-400 bg-white dark:bg-neutral-900 rounded-xl border border-dashed border-gray-300">이 폴더(창고)에는 아직 등록된 BOM이 없습니다.</div> :
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredBoms.map(bom => (
            <div key={bom.id} className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 overflow-hidden shadow-sm hover:shadow transition-shadow group">
              <div className="p-4 flex items-start justify-between">
                <div 
                  className="flex items-start gap-3 cursor-pointer flex-1"
                  onClick={() => setExpandedBom(expandedBom === bom.id ? null : bom.id)}
                >
                  <div className="p-2 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-500 rounded-lg">
                    <Package className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="font-bold text-gray-900 dark:text-white text-lg">{bom.product_name}</p>
                    <div className="flex items-center gap-2 mt-1 text-xs text-gray-500">
                      <span className="bg-gray-100 dark:bg-neutral-800 px-2 py-0.5 rounded text-gray-600 font-medium max-w-[200px] truncate" title={bom.warehouse_name}>
                        {bom.warehouse_ids?.includes('ALL') ? '전체 공용' : (bom.warehouse_ids?.length > 1 ? `${warehouses.find(w => w.id === bom.warehouse_ids[0])?.name || '창고'} 외 ${bom.warehouse_ids.length - 1}곳` : (bom.warehouse_name || '미지정'))}
                      </span>
                      <span>{bom.product_code}</span>
                      <span>· 자재 {bom.materials?.length || 0}종</span>
                    </div>
                  </div>
                </div>
                
                {/* 폴더 이동 버튼 */}
                <button 
                  onClick={(e) => { 
                    e.stopPropagation() 
                    const ids = bom.warehouse_ids || []
                    setShowMoveModal({ id: bom.id, warehouse_ids: ids }) 
                    setMoveModalSelectedIds(ids) 
                  }}
                  className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors relative group/btn"
                  title="다른 창고로 이동"
                >
                  <ArrowRightLeft className="w-5 h-5" />
                </button>
              </div>

              {expandedBom === bom.id && (
                <div className="border-t border-gray-100 dark:border-neutral-800 p-4 bg-gray-50/50 dark:bg-neutral-800/30">
                  <div className="flex justify-between items-start sm:items-center flex-col sm:flex-row gap-2 mb-3">
                    <p className="text-xs font-semibold text-gray-500 uppercase flex items-center gap-1"><Layers className="w-3 h-3"/> 투입 자재 목록 (1{bom.unit} 기준)</p>
                    <div className="text-xs text-indigo-500/80 dark:text-indigo-400/80 flex items-center gap-1 flex-wrap text-right">
                      <FolderOpen className="w-3 h-3" />
                      {bom.warehouse_ids?.includes('ALL') ? '전체 공용' : (bom.warehouse_ids?.length > 0 ? warehouses.filter(w => bom.warehouse_ids.includes(w.id)).map(w => w.name).join(', ') : '소속 창고 미지정')}
                    </div>
                  </div>
                  <div className="space-y-2">
                    {bom.materials?.map((m: any, i: number) => (
                      <div key={i} className="flex justify-between items-center text-sm p-2 bg-white dark:bg-neutral-800 rounded border border-gray-100 dark:border-neutral-700">
                        <span className="text-gray-700 dark:text-gray-300 font-medium">{m.name}</span>
                        <span className="font-bold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 px-2 py-0.5 rounded">{m.qty} {m.unit}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      }

      {/* BOM 등록 모달 */}
      {showBomForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800 overflow-hidden max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-5 border-b bg-gray-50/50 dark:bg-neutral-800/30 border-gray-100 dark:border-neutral-800">
              <h2 className="font-bold text-lg flex items-center gap-2"><Plus className="w-5 h-5 text-indigo-500"/> 신규 BOM 레시피 설계</h2>
              <button onClick={() => setShowBomForm(false)} className="p-1 hover:bg-gray-200 dark:hover:bg-neutral-800 rounded-lg transition-colors"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <form onSubmit={handleBomAdd} className="p-5 space-y-4 overflow-y-auto flex-1">
              <div>
                <label className="text-sm font-bold text-gray-700 dark:text-gray-300 mb-1.5 block">이 BOM 레시피를 사용할 창고 선택 * (다중 선택 가능)</label>
                <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto p-2 bg-gray-50 dark:bg-neutral-950 border border-gray-200 dark:border-neutral-800 rounded-xl">
                  <label className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${bomForm.warehouse_ids.includes('ALL') ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-gray-200 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-800'}`}>
                    <input type="checkbox" className="w-4 h-4 text-indigo-600 rounded"
                      checked={bomForm.warehouse_ids.includes('ALL')}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setBomForm(f => ({ ...f, warehouse_ids: ['ALL'] }))
                        } else {
                          setBomForm(f => ({ ...f, warehouse_ids: [] }))
                        }
                      }}
                    />
                    <span className="font-bold text-xs text-gray-800 dark:text-white">전체 공용</span>
                  </label>
                  {warehouses.map(w => (
                    <label key={w.id} className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${bomForm.warehouse_ids.includes(w.id) ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-gray-200 dark:border-neutral-700 hover:bg-gray-50 dark:hover:bg-neutral-800'}`}>
                      <input type="checkbox" className="w-4 h-4 text-indigo-600 rounded"
                        checked={bomForm.warehouse_ids.includes(w.id)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setBomForm(f => ({ ...f, warehouse_ids: [...f.warehouse_ids.filter(id => id !== 'ALL'), w.id] }))
                          } else {
                            setBomForm(f => ({ ...f, warehouse_ids: f.warehouse_ids.filter(id => id !== w.id) }))
                          }
                        }}
                      />
                      <span className="text-xs text-gray-700 dark:text-gray-300 truncate">{w.name}</span>
                    </label>
                  ))}
                </div>
                {bomForm.warehouse_ids.length === 0 && <p className="text-xs text-red-500 mt-1">* 1개 이상의 창고를 선택하거나 전체 공용을 선택하세요.</p>}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-bold text-gray-700 dark:text-gray-300">제품명 *</label>
                  <input required value={bomForm.product_name} onChange={e => setBomForm(f => ({ ...f, product_name: e.target.value }))} className="w-full mt-1.5 px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none" placeholder="예: 스마트 의자 A형" />
                </div>
                <div>
                  <label className="text-sm font-bold text-gray-700 dark:text-gray-300">제품 코드</label>
                  <input value={bomForm.product_code} onChange={e => setBomForm(f => ({ ...f, product_code: e.target.value }))} className="w-full mt-1.5 px-3 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-transparent focus:ring-2 focus:ring-indigo-500 outline-none" placeholder="예: CHAIR-A001" />
                </div>
              </div>
              <div className="bg-gray-50 dark:bg-neutral-800/50 p-4 rounded-xl border border-gray-100 dark:border-neutral-800">
                <div className="flex items-center justify-between mb-3">
                  <label className="text-sm font-bold text-gray-700 dark:text-gray-300">투입 자재 (1개 생산 기준)</label>
                  <button type="button" onClick={() => setBomForm(f => ({ ...f, materials: [...f.materials, { name: '', qty: '', unit: 'kg' }] }))}
                    className="text-xs text-indigo-600 font-bold bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg flex items-center gap-1 transition-colors"><Plus className="w-3 h-3" />자재 열 추가</button>
                </div>
                <div className="space-y-2">
                  {bomForm.materials.map((m, i) => (
                    <div key={i} className="flex gap-2 items-center bg-white dark:bg-neutral-900 p-2 rounded-lg border border-gray-200 dark:border-neutral-700 shadow-sm">
                      <input placeholder="자재명 (정확히 입력)" value={m.name} onChange={e => { const ms = [...bomForm.materials]; ms[i].name = e.target.value; setBomForm(f => ({ ...f, materials: ms })) }}
                        className="flex-1 px-3 py-2 border-none rounded text-sm bg-transparent focus:ring-1 focus:ring-indigo-500 outline-none" />
                      <div className="w-px h-6 bg-gray-200"></div>
                      <input placeholder="수량" type="number" step="0.01" value={m.qty} onChange={e => { const ms = [...bomForm.materials]; ms[i].qty = e.target.value; setBomForm(f => ({ ...f, materials: ms })) }}
                        className="w-20 px-3 py-2 border-none rounded text-sm bg-transparent text-right font-medium focus:ring-1 focus:ring-indigo-500 outline-none" />
                      <select value={m.unit} onChange={e => { const ms = [...bomForm.materials]; ms[i].unit = e.target.value; setBomForm(f => ({ ...f, materials: ms })) }}
                        className="w-20 px-2 py-2 border-none rounded text-sm bg-transparent font-medium text-gray-500 focus:ring-1 focus:ring-indigo-500 outline-none cursor-pointer">
                        {['kg', 'g', 'L', 'mL', '개', 'm', 'EA'].map(u => <option key={u}>{u}</option>)}
                      </select>
                      {bomForm.materials.length > 1 && <button type="button" onClick={() => setBomForm(f => ({ ...f, materials: f.materials.filter((_, j) => j !== i) }))} className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-md transition-colors"><X className="w-4 h-4" /></button>}
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex gap-3 pt-4">
                <button type="button" onClick={() => setShowBomForm(false)} className="flex-1 py-3 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50 transition-colors">취소</button>
                <button type="submit" className="flex-1 py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md transition-all active:scale-[0.98]">BOM 등록 확정</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* BOM 창고 이동 모달 */}
      {showMoveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-sm border border-gray-200 dark:border-neutral-800 overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b bg-gray-50/50 dark:bg-neutral-800/30 border-gray-100 dark:border-neutral-800">
              <h2 className="font-bold text-base flex items-center gap-2"><ArrowRightLeft className="w-4 h-4 text-indigo-500" /> BOM 사용 창고 변경</h2>
              <button onClick={() => setShowMoveModal(null)} className="p-1 hover:bg-gray-200 rounded-lg transition-colors"><X className="w-5 h-5 text-gray-500" /></button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-gray-500">이 BOM을 사용하거나 소속시킬 대상 창고를 설정하세요.</p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto p-2 bg-gray-50 dark:bg-neutral-950 border rounded-xl">
                <label className="flex items-center gap-2 p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded cursor-pointer">
                  <input type="checkbox" className="w-4 h-4 text-indigo-600 rounded"
                    checked={moveModalSelectedIds.includes('ALL')}
                    onChange={(e) => {
                      if (e.target.checked) setMoveModalSelectedIds(['ALL'])
                      else setMoveModalSelectedIds([])
                    }}
                  />
                  <span className="text-xs font-bold text-gray-800 dark:text-white">전체 공용</span>
                </label>
                {warehouses.map(w => (
                  <label key={w.id} className="flex items-center gap-2 p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded cursor-pointer">
                    <input type="checkbox" className="w-4 h-4 text-indigo-600 rounded"
                      checked={moveModalSelectedIds.includes(w.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setMoveModalSelectedIds(prev => [...prev.filter(id => id !== 'ALL'), w.id])
                        } else {
                          setMoveModalSelectedIds(prev => prev.filter(id => id !== w.id))
                        }
                      }}
                    />
                    <span className="text-xs text-gray-700 dark:text-gray-300">{w.name}</span>
                  </label>
                ))}
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={() => setShowMoveModal(null)} className="flex-1 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-50 transition-colors">취소</button>
                <button onClick={() => handleBomMove(showMoveModal.id, moveModalSelectedIds)} className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-md">변경 사항 저장</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
